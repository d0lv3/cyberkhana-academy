import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, Code, Eye, EyeOff, Image, Pencil, Plus, Trophy } from 'lucide-react';
import CoverImageUploader from '../../components/creators/CoverImageUploader';
import ShareTab from '../../components/creators/ShareTab';
import StatusBadge from '../../components/creators/StatusBadge';
import StudioList, { type ListGroup, type ListRow, type ListScope } from '../../components/creators/studio/StudioList';
import { btnPrimary, btnQuiet, btnSecond, controlCls, Dialog, MoreMenu, type MenuAction } from '../../components/creators/studio/ui';
import { studioType } from '../../components/creators/studio/studioTypes';
import { count } from '../../components/creators/studio/format';
import { checksOfConcept, checksOfLanguage, checksOfProgrammingModule } from '../../components/creators/studio/checks';
import {
  confirmDelete,
  deleteAction,
  leaveAction,
  leaveShare,
  loadShares,
  ownerName,
  pendingFirst,
  publishAction,
  sayFailed,
  switchAnyone,
  switchPublished,
  useRemote,
  withStatus,
} from '../../components/creators/studio/listData';
import { confirmDialog } from '../../components/ui/ConfirmHost';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { hasPerm } from '../../services/permissions';
import {
  getAllProgrammingLanguagesForAdmin,
  getProgrammingLanguages,
  isBuiltinLanguage,
  programmingLanguages,
} from '../../data/programming';
import type { ProgrammingConcept, ProgrammingLanguage, ProgrammingModule } from '../../data/programming/types';
import {
  deleteProgrammingConcept,
  deleteProgrammingLanguage,
  deleteProgrammingModule,
  fetchAllModeratableProgrammingForAdmin,
  getCreatorLanguages,
  getCreatorProgrammingPatches,
  isBuiltinLanguageHidden,
  saveProgrammingAsAdmin,
  saveProgrammingConcept,
  saveProgrammingLanguage,
  saveProgrammingLanguageCoverSvg,
  saveProgrammingModule,
  setBuiltinLanguageHidden,
  type AdminProgrammingPatch,
} from '../../services/creatorDataService';
import {
  statusOf,
  type CreatorMeta,
  type CreatorProgrammingConcept,
  type CreatorProgrammingLanguage,
  type ProgrammingPatch,
} from '../../services/creatorTypes';
import { deleteSharedProgramming, saveSharedProgramming, BUCKET_LABEL } from '../../services/collabService';
import { stashSet } from '../../services/studioStash';
import { pickText } from '../../services/contentLang';
import { ADMIN_PROGRAMMING_STASH, type AdminProgrammingStash } from './programmingEditStash';

const type = studioType('programming');
const BUCKET = 'programming-patches' as const;

type StudioModule = ProgrammingModule & Partial<CreatorMeta>;
/** Whose patch something is in, when it is not mine. */
interface Owner {
  id: string;
  name: string;
  how: 'admin' | 'shared';
}

/** Short glyph for a language. Matches LanguageCard. */
const glyphFor = (l: Pick<ProgrammingLanguage, 'slug' | 'name'>): string =>
  ({ python: 'Py', c: 'C', cpp: 'C++', rust: 'Rs', bash: '$_' })[l.slug] ?? l.name.slice(0, 2);

/** The line above a language's modules: what it is, and what can be done to it. */
const LanguageBar: React.FC<{
  language: ProgrammingLanguage;
  meta: string;
  note?: string;
  status?: React.ReactNode;
  addTo?: string;
  actions: MenuAction[];
}> = ({ language, meta, note, status, addTo, actions }) => {
  const { lang } = useLang();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[#1f2a3e] pb-2.5">
      <span
        aria-hidden
        dir="ltr"
        className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[10px] border text-xs font-bold"
        style={{ color: language.color, borderColor: `${language.color}40`, backgroundColor: `${language.color}14` }}
      >
        {glyphFor(language)}
      </span>
      <span className="text-[15px] font-semibold text-[#f3f6ff]">
        <bdi>{language.name}</bdi>
      </span>
      <span className="text-[13px] text-[#9aa5bf]">{meta}</span>
      {status}
      {note && <span className="text-[13px] font-medium text-[#f3a43a]">{note}</span>}
      <span className="ms-auto flex items-center gap-1">
        {addTo && (
          <Link to={addTo} className={btnQuiet}>
            <Plus size={16} aria-hidden /> {lang === 'ar' ? 'أضف وحدة' : 'Add a module'}
          </Link>
        )}
        {actions.length > 0 && <MoreMenu actions={actions} of={language.name} />}
      </span>
    </div>
  );
};

/** Where a new concept goes. Asked first, because everything after depends on
 *  it: the language decides what runs the code. */
const NewConcept: React.FC<{
  languages: { language: ProgrammingLanguage; modules: StudioModule[] }[];
  onClose: () => void;
}> = ({ languages, onClose }) => {
  const { lang } = useLang();
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  const navigate = useNavigate();
  const [slug, setSlug] = useState(() => (languages.find((l) => l.modules.length) ?? languages[0])?.language.slug ?? '');
  const chosen = languages.find((l) => l.language.slug === slug);
  const [moduleSlug, setModuleSlug] = useState('');
  const picked = chosen?.modules.find((m) => m.slug === moduleSlug) ?? chosen?.modules[0];

  return (
    <Dialog label={t('Where does the new concept go?', 'أين يوضع المفهوم الجديد؟')} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (picked) navigate(`/creators/programming/new-concept/${slug}/${picked.slug}`);
        }}
        className="space-y-5"
      >
        <div>
          <h2 className="text-lg font-semibold text-[#f3f6ff]">{t('Where does it go?', 'أين يوضع؟')}</h2>
          <p className="mt-1 text-sm text-[#9aa5bf]">
            {t('A lesson or challenge sits in a module, and runs in that module’s language.', 'يوضع الدرس أو التحدي في وحدة، ويعمل بلغتها البرمجية.')}
          </p>
        </div>
        <label className="block space-y-1.5">
          <span className="text-[13px] font-semibold text-[#b4bcd0]">{t('Language', 'لغة البرمجة')}</span>
          <select data-autofocus value={slug} onChange={(e) => setSlug(e.target.value)} className={`${controlCls} w-full px-3`}>
            {languages.map(({ language }) => (
              <option key={language.slug} value={language.slug}>
                {language.name}
              </option>
            ))}
          </select>
        </label>
        {chosen && chosen.modules.length > 0 ? (
          <label className="block space-y-1.5">
            <span className="text-[13px] font-semibold text-[#b4bcd0]">{t('Module', 'الوحدة')}</span>
            <select value={picked?.slug ?? ''} onChange={(e) => setModuleSlug(e.target.value)} className={`${controlCls} w-full px-3`}>
              {chosen.modules.map((m) => (
                <option key={m.id} value={m.slug}>
                  {pickText(m.title, lang) || t('Untitled module', 'وحدة بلا عنوان')}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="rounded-xl border border-[#263248] bg-[#0b1019] px-4 py-3 text-sm text-[#d2d7e3]">
            {t('This language has no modules yet. Add one first.', 'لا وحدات في هذه اللغة بعد. أضف وحدة أولًا.')}
          </p>
        )}
        <div className="flex flex-wrap gap-2.5">
          {picked ? (
            <button type="submit" className={btnPrimary}>
              {t('Start writing', 'ابدأ الكتابة')}
            </button>
          ) : (
            <Link to={`/creators/programming/new-module/${slug}`} className={btnPrimary}>
              {t('Add a module', 'أضف وحدة')}
            </Link>
          )}
          {picked && (
            <Link to={`/creators/programming/new-module/${slug}`} className={btnSecond}>
              {t('A new module instead', 'في وحدة جديدة')}
            </Link>
          )}
          <button type="button" onClick={onClose} className={btnQuiet}>
            {t('Cancel', 'إلغاء')}
          </button>
        </div>
      </form>
    </Dialog>
  );
};

/** Programming content, laid out as learners meet it: language, module, concept. */
const ProgrammingCreator: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { lang } = useLang();
  const { user } = useAuth();
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  const canWrite = hasPerm(user, 'programming');
  const canLanguages = hasPerm(user, 'programming-languages');
  const isAdmin = user?.role === 'admin';
  const [, redraw] = useState(0);
  const changed = () => redraw((n) => n + 1);
  const [coverOf, setCoverOf] = useState<string | null>(null);

  const patches = getCreatorProgrammingPatches();
  const patchOf = (slug: string) => patches.find((p) => p.languageSlug === slug);

  const everyone = useRemote<AdminProgrammingPatch[]>(isAdmin ? fetchAllModeratableProgrammingForAdmin : null, []);
  const shared = useRemote(loadShares<ProgrammingPatch>(BUCKET), []);

  /* The catalog, plus my own languages that are not published yet. An admin's
     includes the built-in ones they have hidden, so one can be brought back. */
  const catalog = isAdmin ? getAllProgrammingLanguagesForAdmin() : getProgrammingLanguages();
  const listed = new Set(catalog.map((l) => l.slug));
  const languages: ProgrammingLanguage[] = [
    ...catalog,
    ...getCreatorLanguages()
      .filter((def) => !listed.has(def.slug))
      .map((def) => ({
        id: def.slug,
        slug: def.slug,
        name: def.name,
        color: def.color || type.color,
        available: true,
        description: def.description ?? { en: '', ar: '' },
        coverSvg: patchOf(def.slug)?.languageCoverSvg,
        modules: [],
      })),
  ];
  const languageOf = (slug: string): ProgrammingLanguage =>
    languages.find((l) => l.slug === slug) ?? {
      id: slug,
      slug,
      name: slug,
      color: type.color,
      available: true,
      description: { en: '', ar: '' },
      modules: [],
    };

  /** A language's modules as the Studio shows them: what learners see, and my
   *  own drafts, which the catalog keeps back. */
  const modulesOf = (language: ProgrammingLanguage): StudioModule[] => {
    const seen = new Set(language.modules.map((m) => m.id));
    const drafts = (patchOf(language.slug)?.newModules ?? []).filter((m) => !seen.has(m.id));
    return [...language.modules, ...drafts].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  };

  const conceptName = (c: { title: { en: string; ar: string } }) => pickText(c.title, lang) || t('Untitled concept', 'مفهوم بلا عنوان');
  const moduleName = (m: { title: { en: string; ar: string } }) => pickText(m.title, lang) || t('Untitled module', 'وحدة بلا عنوان');
  const kindOf = (c: ProgrammingConcept) => {
    if (c.type !== 'challenge') return t('Lesson', 'درس');
    const tests = c.testCases?.length ?? 0;
    return tests ? t(`Challenge, ${count(tests, 'test', 'en')}`, `تحدٍّ، ${count(tests, 'test', 'ar')}`) : t('Challenge', 'تحدٍّ');
  };
  const by = (text: string, who: string | null) =>
    who === null ? t(`${text}, by you`, `${text}، بقلمك`) : t(`${text}, by ${who}`, `${text}، بقلم ${who}`);

  /* ── Opening something that is not in my own patches ── */
  const stash = (entry: AdminProgrammingStash) => stashSet(ADMIN_PROGRAMMING_STASH, JSON.stringify(entry));
  const tail = (how: string, publish: boolean) => `?${how}=1${publish ? '&publish=1' : ''}`;
  const openConcept = (owner: Owner, languageSlug: string, moduleSlug: string, item: CreatorProgrammingConcept, publish = false) => {
    stash({ kind: 'concept', ownerId: owner.id, ownerName: owner.name, languageSlug, moduleSlug, item });
    navigate(`/creators/programming/${languageSlug}/${moduleSlug}/${item.slug}${tail(owner.how, publish)}`);
  };
  const openModule = (owner: Owner, languageSlug: string, item: StudioModule, publish = false) => {
    stash({ kind: 'module', ownerId: owner.id, ownerName: owner.name, languageSlug, item });
    navigate(`/creators/programming/edit-module/${languageSlug}/${item.id}${tail(owner.how, publish)}`);
  };
  const openLanguage = (owner: Owner, item: CreatorProgrammingLanguage, publish = false) => {
    stash({ kind: 'language', ownerId: owner.id, ownerName: owner.name, languageSlug: item.slug, item });
    navigate(`/creators/programming/edit-language/${item.slug}${tail(owner.how, publish)}`);
  };

  /* ── A language's own menu ── */
  const languageActions = (language: ProgrammingLanguage): MenuAction[] => {
    const { slug, name } = language;
    const own = patchOf(slug)?.newLanguage;
    const builtin = isBuiltinLanguage(slug);
    const actions: MenuAction[] = [];

    if (builtin && isAdmin) {
      /* Someone may have edited this built-in already. Theirs is the copy in
         force, so that is the one to change, not a second one beside it. */
      const theirs = everyone.data.find((p) => p.languageSlug === slug && p.newLanguage && p._ownerId !== user?._id);
      const hidden = isBuiltinLanguageHidden(slug);
      actions.push({
        id: 'edit',
        label: t('Edit language', 'تعديل اللغة'),
        icon: Pencil,
        run: () =>
          !own && theirs?.newLanguage
            ? openLanguage({ id: theirs._ownerId, name: theirs._ownerName, how: 'admin' }, theirs.newLanguage)
            : navigate(`/creators/programming/edit-language/${slug}?builtin=1`),
      });
      actions.push({
        id: 'visibility',
        label: hidden ? t('Show to learners', 'إظهارها للمتعلمين') : t('Hide from learners', 'إخفاؤها عن المتعلمين'),
        icon: hidden ? Eye : EyeOff,
        run: async () => {
          if (
            !hidden &&
            !(await confirmDialog({
              title: t(`Hide ${name}?`, `إخفاء ${name}؟`),
              message: t(
                "It disappears from every learner's catalog right away. Its content is untouched, and you can bring it back from here.",
                'ستختفي هذه اللغة عن كل المتعلمين فورًا. يبقى محتواها كما هو، ويمكنك إعادتها من هنا.'
              ),
              confirmLabel: t('Hide', 'إخفاء'),
              cancelLabel: t('Cancel', 'إلغاء'),
            }))
          )
            return;
          setBuiltinLanguageHidden(slug, !hidden);
          changed();
        },
      });
    } else if (own && canLanguages) {
      const status = statusOf(own);
      const to = `/creators/programming/edit-language/${slug}`;
      actions.push({ id: 'edit', label: t('Edit language', 'تعديل اللغة'), icon: Pencil, run: () => navigate(to) });
      actions.push(
        publishAction(status, lang, async () => {
          const done = await switchPublished({
            title: name,
            status,
            checks: checksOfLanguage(own, lang),
            save: (next) => saveProgrammingLanguage(withStatus(own, next)),
            openEditor: () => navigate(`${to}?publish=1`),
            lang,
          });
          if (done) changed();
        })
      );
    }
    if (canWrite || canLanguages) {
      actions.push({ id: 'cover', label: t('Cover image', 'صورة الغلاف'), icon: Image, run: () => setCoverOf(slug) });
    }
    if (own && !builtin && canLanguages) {
      actions.push(
        deleteAction(
          lang,
          async () => {
            const ok = await confirmDelete({
              title: t(`Delete ${name}?`, `حذف ${name}؟`),
              message: t(
                'This language and ALL of its modules and concepts will be permanently removed.',
                'ستُحذف هذه اللغة وكل وحداتها ومفاهيمها نهائيًا.'
              ),
              lang,
            });
            if (!ok) return;
            deleteProgrammingLanguage(slug);
            changed();
          },
          t('Delete language', 'حذف اللغة')
        )
      );
    }
    return actions;
  };

  const languageBar = (language: ProgrammingLanguage, shown: { modules: number; concepts: number }) => {
    const own = patchOf(language.slug)?.newLanguage;
    const hidden = isAdmin && isBuiltinLanguage(language.slug) && isBuiltinLanguageHidden(language.slug);
    return (
      <LanguageBar
        language={language}
        meta={`${count(shown.modules, 'module', lang)}${t(', ', '، ')}${count(shown.concepts, 'concept', lang)}`}
        status={own && !isBuiltinLanguage(language.slug) ? <StatusBadge status={statusOf(own)} /> : undefined}
        note={hidden ? t('Hidden from learners', 'مخفية عن المتعلمين') : undefined}
        addTo={language.available && canWrite ? `/creators/programming/new-module/${language.slug}` : undefined}
        actions={languageActions(language)}
      />
    );
  };

  /* ── Mine ── */
  const ownConceptRow = (languageSlug: string, moduleSlug: string, concept: CreatorProgrammingConcept): ListRow => {
    const status = statusOf(concept);
    const to = `/creators/programming/${languageSlug}/${moduleSlug}/${concept.slug}`;
    const original = programmingLanguages.some((l) => l.modules.some((m) => m.concepts.some((c) => c.id === concept.id)));
    return {
      key: concept.id,
      title: conceptName(concept),
      subtitle: kindOf(concept),
      words: `${concept.title.en} ${concept.title.ar} ${languageSlug}`,
      icon: concept.type === 'challenge' ? Trophy : BookOpen,
      updatedAt: concept.updatedAt,
      status,
      to,
      actions: [
        publishAction(status, lang, async () => {
          const done = await switchPublished({
            title: conceptName(concept),
            original,
            status,
            checks: checksOfConcept(concept, languageSlug, lang),
            save: (next) => saveProgrammingConcept(languageSlug, moduleSlug, withStatus(concept, next)),
            openEditor: () => navigate(`${to}?publish=1`),
            lang,
          });
          if (done) changed();
        }),
        deleteAction(lang, async () => {
          const ok = await confirmDelete({
            title: t(`Delete "${conceptName(concept)}"?`, `حذف «${conceptName(concept)}»؟`),
            message: original
              ? t(
                  'Your edited copy is removed for good, and the built-in one comes back in its place.',
                  'ستُحذف نسختك المعدّلة نهائيًا، ويعود الأصل المدمج مكانها.'
                )
              : t('It will be permanently removed.', 'سيُحذف نهائيًا.'),
            lang,
          });
          if (!ok) return;
          deleteProgrammingConcept(languageSlug, moduleSlug, concept.id);
          changed();
        }),
      ],
    };
  };

  const ownModuleActions = (language: ProgrammingLanguage, mod: StudioModule, concepts: CreatorProgrammingConcept[]): MenuAction[] => {
    const status = statusOf(mod);
    const to = `/creators/programming/edit-module/${language.slug}/${mod.id}`;
    const original = programmingLanguages.some((l) => l.modules.some((m) => m.id === mod.id));
    return [
      publishAction(status, lang, async () => {
        const done = await switchPublished({
          title: moduleName(mod),
          original,
          status,
          checks: checksOfProgrammingModule(mod, lang),
          save: (next) => saveProgrammingModule(language.slug, withStatus(mod, next)),
          openEditor: () => navigate(`${to}?publish=1`),
          lang,
        });
        if (done) changed();
      }),
      deleteAction(
        lang,
        async () => {
          const ok = await confirmDelete({
            title: t(`Delete the module "${moduleName(mod)}"?`, `حذف وحدة «${moduleName(mod)}»؟`),
            message: original
              ? t(
                  'Your edited copy is removed for good, and the built-in module comes back. Your concepts in it stay.',
                  'ستُحذف نسختك المعدّلة نهائيًا، وتعود الوحدة المدمجة. تبقى مفاهيمك فيها كما هي.'
                )
              : concepts.length
                ? t(
                    `The module and your ${count(concepts.length, 'concept', 'en')} in it will be permanently removed.`,
                    `ستُحذف الوحدة نهائيًا مع ما كتبته فيها (${count(concepts.length, 'concept', 'ar')}).`
                  )
                : t('It will be permanently removed.', 'ستُحذف نهائيًا.'),
            lang,
          });
          if (!ok) return;
          if (!original) for (const c of concepts) deleteProgrammingConcept(language.slug, mod.slug, c.id);
          deleteProgrammingModule(language.slug, mod.id);
          changed();
        },
        t('Delete module', 'حذف الوحدة')
      ),
    ];
  };

  const mineGroups: ListGroup[] = [];
  const inOrder = [...patches].sort(
    (a, b) => languages.findIndex((l) => l.slug === a.languageSlug) - languages.findIndex((l) => l.slug === b.languageSlug)
  );
  for (const patch of inOrder) {
    const language = languageOf(patch.languageSlug);
    const concepts = Object.entries(patch.newConcepts ?? {}).filter(([, list]) => list.length > 0);
    const ownIds = new Set(patch.newModules.map((m) => m.id));
    const groups: ListGroup[] = [];
    const seen = new Set<string>();
    for (const mod of modulesOf(language)) {
      const mineIn = patch.newConcepts[mod.slug] ?? [];
      if (!ownIds.has(mod.id) && !mineIn.length) continue;
      seen.add(mod.slug);
      const own = patch.newModules.find((m) => m.id === mod.id) as StudioModule | undefined;
      groups.push({
        key: `${patch.languageSlug}/${mod.id}`,
        parent: language.name,
        name: moduleName(own ?? mod),
        meta: count(mineIn.length, 'concept', lang),
        status: own ? statusOf(own) : undefined,
        edit: own ? { label: t('Edit module', 'تعديل الوحدة'), to: `/creators/programming/edit-module/${patch.languageSlug}/${mod.id}` } : undefined,
        actions: own ? ownModuleActions(language, own, mineIn) : undefined,
        rows: mineIn
          .slice()
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
          .map((c) => ownConceptRow(patch.languageSlug, mod.slug, c)),
        add: canWrite
          ? {
              label: t(`Add a concept to ${moduleName(own ?? mod)}`, `أضف مفهومًا إلى ${moduleName(own ?? mod)}`),
              to: `/creators/programming/new-concept/${patch.languageSlug}/${mod.slug}`,
            }
          : undefined,
      });
    }
    /* Concepts whose module has been deleted. Learners can't reach them, and
       this is the only place left to open or remove them. */
    for (const [slug, list] of concepts) {
      if (seen.has(slug)) continue;
      groups.push({
        key: `${patch.languageSlug}/lost/${slug}`,
        parent: language.name,
        name: slug,
        meta: t('This module is gone, so learners cannot see these', 'حُذفت هذه الوحدة، فلا يرى المتعلمون ما فيها'),
        rows: list.map((c) => ownConceptRow(patch.languageSlug, slug, c)),
      });
    }
    const definesLanguage = !!patch.newLanguage && !isBuiltinLanguage(patch.languageSlug);
    if (!groups.length && definesLanguage) {
      groups.push({ key: `${patch.languageSlug}/none`, rows: [], emptyText: t('No modules in this language yet.', 'لا وحدات في هذه اللغة بعد.') });
    }
    if (!groups.length) continue;
    groups[0].before = languageBar(language, {
      modules: patch.newModules.length,
      concepts: concepts.reduce((n, [, list]) => n + list.length, 0),
    });
    mineGroups.push(...groups);
  }

  /* ── Rows from someone else's patch ── */
  const theirRows = (
    owner: Owner,
    who: string | null,
    languageSlug: string,
    moduleSlug: string,
    list: CreatorProgrammingConcept[],
    reload: () => void
  ): ListRow[] =>
    list.map((concept) => {
      const status = statusOf(concept);
      const mine = who === null;
      const open = (publish = false) =>
        mine
          ? navigate(`/creators/programming/${languageSlug}/${moduleSlug}/${concept.slug}${publish ? '?publish=1' : ''}`)
          : openConcept(owner, languageSlug, moduleSlug, concept, publish);
      const save = (next: Parameters<typeof withStatus>[1]) => {
        const item = withStatus(concept, next);
        if (mine) return saveProgrammingConcept(languageSlug, moduleSlug, item);
        const args = { ownerId: owner.id, languageSlug, kind: 'concept' as const, moduleSlug, item };
        return owner.how === 'shared' ? saveSharedProgramming(args) : saveProgrammingAsAdmin(args);
      };
      const publish = publishAction(status, lang, async () => {
        const common = { title: conceptName(concept), status, checks: checksOfConcept(concept, languageSlug, lang), save, openEditor: () => open(true), lang };
        const done =
          owner.how === 'shared' ? await switchPublished(common) : await switchAnyone({ ...common, mine, author: owner.name });
        if (!done) return;
        changed();
        reload();
      });
      return {
        key: `${owner.id}-${concept.id}`,
        title: conceptName(concept),
        subtitle: owner.how === 'shared' ? kindOf(concept) : by(kindOf(concept), who),
        words: `${concept.title.en} ${concept.title.ar} ${languageSlug}`,
        icon: concept.type === 'challenge' ? Trophy : BookOpen,
        updatedAt: concept.updatedAt,
        status,
        open: () => open(),
        actions:
          owner.how === 'shared'
            ? [
                publish,
                deleteAction(lang, async () => {
                  const ok = await confirmDelete({
                    title: t(`Delete "${conceptName(concept)}"?`, `حذف «${conceptName(concept)}»؟`),
                    message: t(`It will be permanently removed from ${owner.name}'s content.`, `سيُحذف نهائيًا من محتوى ${owner.name}.`),
                    lang,
                  });
                  if (!ok) return;
                  try {
                    await deleteSharedProgramming({ ownerId: owner.id, languageSlug, kind: 'concept', moduleSlug, itemId: concept.id });
                    reload();
                  } catch (err) {
                    await sayFailed(err, lang);
                  }
                }),
              ]
            : [publish],
      };
    });

  const theirModuleActions = (owner: Owner, mine: boolean, languageSlug: string, mod: StudioModule, reload: () => void): MenuAction[] => {
    const status = statusOf(mod);
    const publish = publishAction(status, lang, async () => {
      const common = {
        title: moduleName(mod),
        status,
        checks: checksOfProgrammingModule(mod, lang),
        save: (next: Parameters<typeof withStatus>[1]) => {
          const item = withStatus(mod, next);
          if (mine) return saveProgrammingModule(languageSlug, item);
          const args = { ownerId: owner.id, languageSlug, kind: 'module' as const, item };
          return owner.how === 'shared' ? saveSharedProgramming(args) : saveProgrammingAsAdmin(args);
        },
        openEditor: () =>
          mine ? navigate(`/creators/programming/edit-module/${languageSlug}/${mod.id}?publish=1`) : openModule(owner, languageSlug, mod, true),
        lang,
      };
      const done = owner.how === 'shared' ? await switchPublished(common) : await switchAnyone({ ...common, mine, author: owner.name });
      if (!done) return;
      changed();
      reload();
    });
    if (owner.how !== 'shared') return [publish];
    return [
      publish,
      deleteAction(
        lang,
        async () => {
          const ok = await confirmDelete({
            title: t(`Delete the module "${moduleName(mod)}"?`, `حذف وحدة «${moduleName(mod)}»؟`),
            message: t(
              `The module and all of its concepts will be permanently removed from ${owner.name}'s content.`,
              `ستُحذف الوحدة وكل مفاهيمها نهائيًا من محتوى ${owner.name}.`
            ),
            lang,
          });
          if (!ok) return;
          try {
            await deleteSharedProgramming({ ownerId: owner.id, languageSlug, kind: 'module', itemId: mod.id });
            reload();
          } catch (err) {
            await sayFailed(err, lang);
          }
        },
        t('Delete module', 'حذف الوحدة')
      ),
    ];
  };

  const languageRow = (owner: Owner, mine: boolean, def: CreatorProgrammingLanguage, reload: () => void): ListRow => {
    const status = statusOf(def);
    const open = (publish = false) =>
      mine ? navigate(`/creators/programming/edit-language/${def.slug}${isBuiltinLanguage(def.slug) ? '?builtin=1' : publish ? '?publish=1' : ''}`) : openLanguage(owner, def, publish);
    const actions: MenuAction[] = [];
    // A built-in language has no draft of its own: it is shown or hidden.
    if (!isBuiltinLanguage(def.slug)) {
      actions.push(
        publishAction(status, lang, async () => {
          const common = {
            title: def.name,
            status,
            checks: checksOfLanguage(def, lang),
            save: (next: Parameters<typeof withStatus>[1]) => {
              const item = withStatus(def, next);
              if (mine) return saveProgrammingLanguage(item);
              const args = { ownerId: owner.id, languageSlug: def.slug, kind: 'language' as const, item };
              return owner.how === 'shared' ? saveSharedProgramming(args) : saveProgrammingAsAdmin(args);
            },
            openEditor: () => open(true),
            lang,
          };
          const done = owner.how === 'shared' ? await switchPublished(common) : await switchAnyone({ ...common, mine, author: owner.name });
          if (!done) return;
          changed();
          reload();
        })
      );
    }
    if (owner.how === 'shared') {
      actions.push(
        deleteAction(
          lang,
          async () => {
            const ok = await confirmDelete({
              title: t(`Delete ${def.name}?`, `حذف ${def.name}؟`),
              message: t(
                `This language and ALL of its modules and concepts will be permanently removed from ${owner.name}'s content.`,
                `ستُحذف هذه اللغة وكل وحداتها ومفاهيمها نهائيًا من محتوى ${owner.name}.`
              ),
              lang,
            });
            if (!ok) return;
            try {
              await deleteSharedProgramming({ ownerId: owner.id, languageSlug: def.slug, kind: 'language' });
              reload();
            } catch (err) {
              await sayFailed(err, lang);
            }
          },
          t('Delete language', 'حذف اللغة')
        )
      );
    }
    return {
      key: `${owner.id}-language-${def.slug}`,
      title: def.name,
      subtitle: owner.how === 'shared' ? t('Language', 'لغة برمجة') : by(t('Language', 'لغة برمجة'), mine ? null : owner.name),
      icon: Code,
      color: def.color,
      updatedAt: def.updatedAt,
      status,
      open: () => open(),
      actions,
    };
  };

  /** A module's name when only its address is at hand. */
  const moduleBySlug = (languageSlug: string, slug: string) => modulesOf(languageOf(languageSlug)).find((m) => m.slug === slug);

  /* ── Shared with me ── */
  const sharedGroups: ListGroup[] = shared.data.flatMap((share) => {
    const who = ownerName(share.owner, lang);
    const owner: Owner = { id: share.owner?.id ?? '', name: who, how: 'shared' };
    const groups: ListGroup[] = [];
    const definitions = share.items.filter((p) => p.newLanguage).map((p) => languageRow(owner, false, p.newLanguage!, shared.reload));
    if (definitions.length) groups.push({ key: `${share.grantId}-languages`, name: t('Languages', 'لغات البرمجة'), rows: definitions });
    for (const patch of share.items) {
      const parent = patch.newLanguage?.name ?? languageOf(patch.languageSlug).name;
      const slugs = new Set([...(patch.newModules ?? []).map((m) => m.slug), ...Object.keys(patch.newConcepts ?? {})]);
      for (const slug of slugs) {
        const mod = (patch.newModules ?? []).find((m) => m.slug === slug) as StudioModule | undefined;
        const list = patch.newConcepts?.[slug] ?? [];
        if (!mod && !list.length) continue;
        const known = mod ?? moduleBySlug(patch.languageSlug, slug);
        groups.push({
          key: `${share.grantId}-${patch.languageSlug}-${slug}`,
          parent,
          name: known ? moduleName(known) : slug,
          meta: count(list.length, 'concept', lang),
          status: mod ? statusOf(mod) : undefined,
          edit: mod ? { label: t('Edit module', 'تعديل الوحدة'), open: () => openModule(owner, patch.languageSlug, mod) } : undefined,
          actions: mod ? theirModuleActions(owner, false, patch.languageSlug, mod, shared.reload) : undefined,
          rows: theirRows(owner, who, patch.languageSlug, slug, list, shared.reload),
          emptyText: t('No concepts in this module yet.', 'لا مفاهيم في هذه الوحدة بعد.'),
        });
      }
    }
    if (!groups.length) groups.push({ key: `${share.grantId}-none`, rows: [], emptyText: t('Nothing in it yet.', 'لا يوجد شيء فيها بعد.') });
    groups[0].before = (
      <div className="flex min-h-[44px] flex-wrap items-center gap-3 border-b border-[#1f2a3e] pb-1.5">
        <span className="text-[15px] font-semibold text-[#f3f6ff]">{t(`From ${who}`, `من ${who}`)}</span>
        {share.owner?.username && (
          <span dir="ltr" className="text-[13px] text-[#9aa5bf]">
            @{share.owner.username}
          </span>
        )}
        <span className="ms-auto">
          <MoreMenu
            of={who}
            actions={[
              leaveAction(lang, async () => {
                if (await leaveShare(share, BUCKET_LABEL[BUCKET][lang], lang)) shared.reload();
              }),
            ]}
          />
        </span>
      </div>
    );
    return groups;
  });

  /* ── Everyone (admins) ── */
  const everyoneGroups = useMemo<ListGroup[]>(() => {
    const groups: ListGroup[] = [];
    const ownerIn = (patch: AdminProgrammingPatch): Owner => ({ id: patch._ownerId, name: patch._ownerName, how: 'admin' });
    const isMe = (patch: AdminProgrammingPatch) => patch._ownerId === user?._id;
    const definitions = everyone.data
      .filter((p) => p.newLanguage)
      .map((p) => languageRow(ownerIn(p), isMe(p), p.newLanguage!, everyone.reload))
      .sort(pendingFirst);
    if (definitions.length) groups.push({ key: 'languages', name: t('Languages', 'لغات البرمجة'), rows: definitions });

    const bySlug = new Map<string, { languageSlug: string; slug: string; rows: ListRow[]; mod?: { patch: AdminProgrammingPatch; item: StudioModule } }>();
    const at = (languageSlug: string, slug: string) => {
      const key = `${languageSlug}/${slug}`;
      if (!bySlug.has(key)) bySlug.set(key, { languageSlug, slug, rows: [] });
      return bySlug.get(key)!;
    };
    for (const patch of everyone.data) {
      for (const mod of patch.newModules ?? []) at(patch.languageSlug, mod.slug).mod = { patch, item: mod as StudioModule };
      for (const [slug, list] of Object.entries(patch.newConcepts ?? {})) {
        at(patch.languageSlug, slug).rows.push(
          ...theirRows(ownerIn(patch), isMe(patch) ? null : patch._ownerName, patch.languageSlug, slug, list, everyone.reload)
        );
      }
    }
    const waits = (g: ListGroup) => g.status === 'in_review' || g.rows.some((r) => r.status === 'in_review');
    const modules: ListGroup[] = [...bySlug.values()].map(({ languageSlug, slug, rows, mod }) => {
      const known = mod?.item ?? moduleBySlug(languageSlug, slug);
      const mine = !!mod && isMe(mod.patch);
      return {
        key: `${languageSlug}/${slug}`,
        parent: languageOf(languageSlug).name,
        name: known ? moduleName(known) : slug,
        meta: mod ? by(count(rows.length, 'concept', lang), mine ? null : mod.patch._ownerName) : count(rows.length, 'concept', lang),
        status: mod ? statusOf(mod.item) : undefined,
        edit: mod
          ? mine
            ? { label: t('Edit module', 'تعديل الوحدة'), to: `/creators/programming/edit-module/${languageSlug}/${mod.item.id}` }
            : { label: t('Edit module', 'تعديل الوحدة'), open: () => openModule(ownerIn(mod.patch), languageSlug, mod.item) }
          : undefined,
        actions: mod ? theirModuleActions(ownerIn(mod.patch), mine, languageSlug, mod.item, everyone.reload) : undefined,
        rows: rows.sort(pendingFirst),
        emptyText: t('None of its concepts are published or in review.', 'لا مفهوم فيها منشور أو قيد المراجعة.'),
      };
    });
    modules.sort((a, b) => Number(waits(b)) - Number(waits(a)) || (a.parent ?? '').localeCompare(b.parent ?? ''));
    return [...groups, ...modules];
  }, [everyone.data, lang, user?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Built-in ── */
  const editedByOthers = new Set(everyone.data.flatMap((p) => Object.values(p.newConcepts ?? {}).flat().map((c) => c.id)));
  const modulesByOthers = new Map(
    everyone.data
      .filter((p) => p._ownerId !== user?._id)
      .flatMap((p) => (p.newModules ?? []).map((m) => [m.id, { patch: p, item: m as StudioModule }] as const))
  );
  const builtinGroups: ListGroup[] = programmingLanguages.flatMap((shipped) => {
    const language = languageOf(shipped.slug);
    const patch = patchOf(shipped.slug);
    const groups: ListGroup[] = shipped.modules.map((mod) => {
      const own = patch?.newModules.find((m) => m.id === mod.id) as StudioModule | undefined;
      const theirs = modulesByOthers.get(mod.id);
      const shown = own ?? theirs?.item ?? mod;
      const replaced = new Set((patch?.newConcepts[mod.slug] ?? []).map((c) => c.id));
      return {
        key: `${shipped.slug}/${mod.id}`,
        parent: language.name,
        name: moduleName(shown),
        edit: isAdmin
          ? own
            ? { label: t('Edit module', 'تعديل الوحدة'), to: `/creators/programming/edit-module/${shipped.slug}/${mod.id}` }
            : theirs
              ? {
                  label: t('Edit module', 'تعديل الوحدة'),
                  open: () => openModule({ id: theirs.patch._ownerId, name: theirs.patch._ownerName, how: 'admin' }, shipped.slug, theirs.item),
                }
              : { label: t('Edit module', 'تعديل الوحدة'), to: `/creators/programming/edit-module/${shipped.slug}/${mod.id}?builtin=1` }
          : undefined,
        rows: mod.concepts
          .filter((c) => !replaced.has(c.id) && !editedByOthers.has(c.id))
          .map((c) => ({
            key: c.id,
            title: conceptName(c),
            subtitle: kindOf(c),
            icon: c.type === 'challenge' ? Trophy : BookOpen,
            dateText: t('Built-in', 'مدمج'),
            status: 'published' as const,
            to: isAdmin ? `/creators/programming/${shipped.slug}/${mod.slug}/${c.slug}?builtin=1` : undefined,
          })),
        add: canWrite
          ? {
              label: t(`Add a concept to ${moduleName(shown)}`, `أضف مفهومًا إلى ${moduleName(shown)}`),
              to: `/creators/programming/new-concept/${shipped.slug}/${mod.slug}`,
            }
          : undefined,
        emptyText: t('Every concept in it has been edited.', 'عُدّلت كل مفاهيمها.'),
      };
    });
    if (!groups.length) {
      groups.push({ key: `${shipped.slug}/none`, rows: [], emptyText: t('Nothing is built into this language.', 'لا محتوى مدمج في هذه اللغة.') });
    }
    groups[0].before = languageBar(language, {
      modules: shipped.modules.length,
      concepts: shipped.modules.reduce((n, m) => n + m.concepts.length, 0),
    });
    return groups;
  });

  const scopes: ListScope[] = [
    {
      id: 'mine',
      groups: mineGroups,
      empty: {
        title: t("You haven't written any programming content yet", 'لم تكتب محتوى برمجيًا بعد'),
        text: t(
          'A concept is a lesson with code to try, or a challenge that is marked on its output. Choose a module for it, or add your own.',
          'المفهوم درس مع شيفرة للتجربة، أو تحدٍّ يُصحَّح على مخرجاته. اختر له وحدة، أو أضف وحدتك.'
        ),
        action: canWrite ? (
          <button type="button" onClick={() => put(true)} className={btnPrimary}>
            {t('Write the first one', 'اكتب أول مفهوم')}
          </button>
        ) : undefined,
      },
    },
    {
      id: 'shared',
      groups: sharedGroups,
      state: shared.state,
      retry: shared.reload,
      note: sharedGroups.length
        ? t(
            "You have the owner's rights here: edit, publish and delete. The original author stays on the content.",
            'لديك هنا صلاحيات المالك: التعديل والنشر والحذف. يبقى اسم المؤلف الأصلي على المحتوى.'
          )
        : undefined,
      empty: { title: t('Nobody has shared their programming content with you yet', 'لم يشارك أحد محتواه البرمجي معك بعد') },
    },
    {
      id: 'builtin',
      groups: builtinGroups,
      note: isAdmin
        ? t(
            'These came with the Academy. Updating one creates an editable copy that replaces the original for everyone.',
            'هذا المحتوى جاء مع الأكاديمية. تحديث أي منه ينشئ نسخة قابلة للتعديل تحل محل الأصل للجميع.'
          )
        : t(
            'These came with the Academy. You can add your own modules and concepts beside them.',
            'هذا المحتوى جاء مع الأكاديمية. يمكنك إضافة وحداتك ومفاهيمك إلى جانبه.'
          ),
      empty: { title: t('There is no built-in content here', 'لا محتوى مدمج هنا') },
    },
    ...(isAdmin
      ? [
          {
            id: 'everyone' as const,
            groups: everyoneGroups,
            state: everyone.state,
            retry: everyone.reload,
            note: t(
              "Everything that is live or sent for review, whoever wrote it. Editing keeps the author's name on it. Drafts stay private to their author.",
              'كل ما هو منشور أو مُرسل للمراجعة، مهما كان مؤلفه. يبقى اسم المؤلف عند التعديل، وتبقى المسودات خاصة بأصحابها.'
            ),
            empty: { title: t('Nothing is published or in review yet', 'لا يوجد شيء منشور أو قيد المراجعة بعد') },
          },
        ]
      : []),
  ];

  function put(open: boolean) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (open) next.set('new', '1');
        else next.delete('new');
        return next;
      },
      { replace: true, state: { samePage: true } }
    );
  }

  const cover = coverOf ? languageOf(coverOf) : null;
  return (
    <>
      <StudioList
        type={type}
        scopes={scopes}
        controls={
          (canWrite || canLanguages) && (
            <>
              <ShareTab bucket={BUCKET} label={BUCKET_LABEL[BUCKET][lang]} onChange={shared.reload} />
              {canLanguages && (
                <Link to="/creators/programming/new-language" className={btnSecond}>
                  <Code size={16} aria-hidden /> {t('New language', 'لغة جديدة')}
                </Link>
              )}
            </>
          )
        }
        primary={canWrite ? { label: type.create[lang], onClick: () => put(true) } : undefined}
      />
      {canWrite && params.get('new') === '1' && (
        <NewConcept
          languages={languages.filter((l) => l.available).map((language) => ({ language, modules: modulesOf(language) }))}
          onClose={() => put(false)}
        />
      )}
      {cover && (
        <Dialog label={t(`Cover image for ${cover.name}`, `صورة غلاف ${cover.name}`)} onClose={() => setCoverOf(null)} width={620}>
          <h2 className="mb-1 text-lg font-semibold text-[#f3f6ff]">{t(`Cover image for ${cover.name}`, `صورة غلاف ${cover.name}`)}</h2>
          <p className="mb-5 text-sm text-[#9aa5bf]">
            {t('Learners see a new cover as soon as you choose it.', 'يرى المتعلمون الغلاف الجديد بمجرد اختياره.')}
          </p>
          <CoverImageUploader
            value={cover.coverSvg ?? ''}
            onChange={(svg) => {
              saveProgrammingLanguageCoverSvg(cover.slug, svg);
              changed();
            }}
            accent={cover.color}
            label={t('Cover', 'الغلاف')}
            shownOn={t('the language card', 'بطاقة اللغة')}
          />
          <div className="mt-6 flex justify-end">
            <button type="button" onClick={() => setCoverOf(null)} className={btnSecond}>
              {t('Done', 'تم')}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
};

export default ProgrammingCreator;
