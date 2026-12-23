import React, { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Code } from 'lucide-react';
import EditorFrame from '../../components/creators/studio/EditorFrame';
import { EditorSession, MissingItem } from '../../components/creators/studio/EditorSession';
import OwnerNote from '../../components/creators/studio/OwnerNote';
import { checksOfLanguage, type Check } from '../../components/creators/studio/checks';
import { ColorField, FieldRow, LinkField, Section, TextField } from '../../components/creators/studio/form';
import { count, slugFrom } from '../../components/creators/studio/format';
import { studioType } from '../../components/creators/studio/studioTypes';
import { useStudioEditor } from '../../components/creators/studio/useStudioEditor';
import { useWritingLanguage } from '../../components/creators/studio/useWritingLanguage';
import { LocalizedInput } from '../../components/creators/module-editor/fields';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { getAllProgrammingLanguagesForAdmin, isBuiltinLanguage, programmingLanguages } from '../../data/programming';
import { getCreatorLanguageBySlug, saveProgrammingAsAdmin, saveProgrammingLanguage } from '../../services/creatorDataService';
import { hasText, otherLang, pairOf, pickText, type Pair } from '../../services/contentLang';
import { makeCreatorMeta, statusOf, type ContentStatus, type CreatorProgrammingLanguage } from '../../services/creatorTypes';
import { stashGet, stashSet } from '../../services/studioStash';
import { ADMIN_PROGRAMMING_STASH, type AdminProgrammingStash } from './programmingEditStash';

/* ─── Programming language editor ───
 *
 * A language is a name, a colour and a description. Everything in it is filed
 * under its address, so unlike anything else in the Studio it is made on
 * purpose, with a button, and not from the first letters typed. Making one
 * takes the 'programming-languages' permission, which the server checks.
 */

const type = studioType('programming');
const EMPTY: Pair = { en: '', ar: '' };

interface Fields {
  name: string;
  slug: string;
  color: string;
  description: Pair;
}

const Editor: React.FC = () => {
  const { slug: id } = useParams<{ slug: string }>();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { lang: ui } = useLang();
  const t = (en: string, ar: string) => (ui === 'ar' ? ar : en);
  const foreign = params.get('admin') === '1' || params.get('shared') === '1';
  /* A language that ships with the Academy. An update writes a copy that
     replaces its name, colour and description. Its modules and concepts are
     edited one by one from the list. */
  const builtin = params.get('builtin') === '1' && user?.role === 'admin' && !!id && isBuiltinLanguage(id);

  const [fields, setFields] = useState<Fields>({ name: '', slug: '', color: '#9fef00', description: EMPTY });
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields((f) => ({ ...f, [key]: value }));

  const [missing, setMissing] = useState(false);
  const [owner, setOwner] = useState<{ ownerId: string; ownerName: string } | null>(null);
  const saved = useRef<CreatorProgrammingLanguage | null>(null);
  const { editing, language } = useWritingLanguage();
  const address = id ?? saved.current?.slug ?? slugFrom(fields.slug);

  const persist = async (status: ContentStatus) => {
    const before = saved.current;
    const author = user?.displayName || 'CyberKhana';
    const def: CreatorProgrammingLanguage = {
      ...(before ?? {}),
      ...(before
        ? { isCreatorContent: true as const, authorName: before.authorName || author, createdAt: before.createdAt || new Date().toISOString() }
        : makeCreatorMeta(status, author)),
      slug: address,
      name: fields.name.trim(),
      color: fields.color,
      description: pairOf(fields.description.en.trim(), fields.description.ar.trim()),
      status,
      isPublished: status === 'published',
      updatedAt: new Date().toISOString(),
    };
    if (owner) {
      await saveProgrammingAsAdmin({ ownerId: owner.ownerId, languageSlug: address, kind: 'language', item: def });
      const stash: AdminProgrammingStash = { kind: 'language', ...owner, languageSlug: address, item: def };
      stashSet(ADMIN_PROGRAMMING_STASH, JSON.stringify(stash));
      saved.current = def;
      return { updatedAt: def.updatedAt };
    }
    saveProgrammingLanguage(def);
    saved.current = getCreatorLanguageBySlug(address) ?? def;
    return { updatedAt: saved.current.updatedAt, path: id ? undefined : `/creators/programming/edit-language/${address}` };
  };

  const editor = useStudioEditor({
    snapshot: JSON.stringify(fields),
    restore: (text) => setFields((f) => ({ ...f, ...(JSON.parse(text) as Partial<Fields>) })),
    persist,
    existing: !!id,
    worthKeeping: hasText(fields.name) || hasText(fields.description.en) || hasText(fields.description.ar),
    createsItself: false,
    remote: !!owner,
    stored: owner || !address ? null : { bucket: 'programming-patches', key: address },
    heldKey: address ? `${owner ? `${owner.ownerId}:` : ''}programming-language:${address}` : null,
  });

  useEffect(() => {
    if (!id || saved.current) return;
    let def = foreign ? undefined : getCreatorLanguageBySlug(id);
    let base = def?.updatedAt ?? '';
    if (!def && builtin) {
      // What is actually live, whoever wrote it, is what editing starts from.
      const original = programmingLanguages.find((l) => l.slug === id);
      if (original) {
        def = {
          ...makeCreatorMeta('published', 'CyberKhana'),
          slug: original.slug,
          name: original.name,
          color: original.color,
          description: original.description,
        };
      }
      base = 'builtin';
    }
    if (foreign) {
      try {
        const stash = JSON.parse(stashGet(ADMIN_PROGRAMMING_STASH) ?? 'null') as AdminProgrammingStash | null;
        if (stash?.kind === 'language' && stash.item.slug === id) {
          def = stash.item;
          base = def.updatedAt ?? '';
          setOwner({ ownerId: stash.ownerId, ownerName: stash.ownerName });
        }
      } catch {
        /* nothing usable was handed over: said below */
      }
    }
    if (!def) {
      setMissing(true);
      return;
    }
    saved.current = def;
    setFields({
      name: def.name,
      slug: def.slug,
      color: def.color || '#9fef00',
      description: pairOf(def.description?.en, def.description?.ar),
    });
    /* A built-in language is never a draft: its copy counts from the moment it
       is saved, so it is only ever updated on purpose. */
    editor.loaded({ status: isBuiltinLanguage(id) ? 'published' : statusOf(def), updatedAt: base });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (missing) return <MissingItem type={type} foreign={foreign} />;

  const { name, description, color } = fields;
  const { lang } = editing;
  const course = getAllProgrammingLanguagesForAdmin().find((l) => l.slug === address);
  const taken = !editor.created && !!address && (!!course || !!getCreatorLanguageBySlug(address));

  const checks: Check[] = checksOfLanguage({ name, description }, ui);
  if (!editor.created && hasText(name) && (!address || taken)) {
    checks.splice(1, 0, {
      id: 'address',
      ok: false,
      required: true,
      text: taken ? t('Another language already uses this link', 'لغة أخرى تستخدم هذا الرابط') : t('Give it a link in Latin letters', 'أضف رابطًا بأحرف لاتينية'),
    });
  }

  return (
    <EditorFrame
      editor={editor}
      type={type}
      icon={Code}
      title={name}
      untitled={t('New language', 'لغة جديدة')}
      checks={checks}
      language={language}
      createLabel={t('Create language', 'إنشاء اللغة')}
      stages={!(id && isBuiltinLanguage(id))}
      preview={{
        lang,
        borrowed: !hasText(description[lang]) && hasText(description[otherLang(lang)]),
        body: (
          <div className="flex items-start gap-4">
            <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl border" style={{ color, borderColor: `${color}40`, backgroundColor: `${color}14` }}>
              <Code size={22} aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="break-words text-[22px] font-bold leading-snug text-[#f3f6ff]">
                {name || <span className="text-[#8592ad]">{t('New language', 'لغة جديدة')}</span>}
              </p>
              <p className="mt-0.5 text-[13px] text-[#9aa5bf]">{count(course?.modules.length ?? 0, 'module', lang)}</p>
              {pickText(description, lang) && <p className="mt-3 text-sm leading-relaxed text-[#b4bcd0]">{pickText(description, lang)}</p>}
            </div>
          </div>
        ),
      }}
      learnerHref={`#/fundamentals/programming/${address}`}
      notice={<OwnerNote owner={owner} builtin={builtin && !owner} what={{ en: 'language', ar: 'لغة' }} />}
    >
      <Section>
        <FieldRow>
          <TextField
            label={t('Name', 'الاسم')}
            value={name}
            onChange={(next) =>
              setFields((f) => ({ ...f, name: next, slug: !editor.created && f.slug === slugFrom(f.name) ? slugFrom(next) : f.slug }))
            }
            placeholder="JavaScript"
            dir="ltr"
            required
          />
          <ColorField label={t('Accent colour', 'اللون')} value={color} onChange={(v) => set('color', v)} />
        </FieldRow>
        <LinkField
          value={fields.slug}
          onChange={(v) => set('slug', v)}
          prefix="/programming/"
          disabled={editor.created}
          hint={
            editor.created
              ? t('It stays as it is, since everything in the language is found through it.', 'يبقى كما هو، فكل ما في اللغة مرتبط به.')
              : t("It can't be changed once the language is created.", 'لا يمكن تغييره بعد إنشاء اللغة.')
          }
          problem={taken ? t('Another language already uses this link.', 'لغة أخرى تستخدم هذا الرابط.') : undefined}
        />
        <LocalizedInput
          label={t('Description', 'الوصف')}
          value={description}
          onChange={(v) => set('description', v)}
          editing={editing}
          multiline
          placeholder={{ en: 'What learners will be able to do with it', ar: 'ما الذي سيتمكن المتعلمون من فعله بها' }}
        />
        <p className="text-[13px] leading-relaxed text-[#8592ad]">
          {t(
            'Its modules, concepts and cover image are added from the Programming list.',
            'تُضاف وحداتها ومفاهيمها وصورة غلافها من قائمة البرمجة.'
          )}
        </p>
      </Section>
    </EditorFrame>
  );
};

const ProgrammingLanguageEditor: React.FC = () => (
  <EditorSession>
    <Editor />
  </EditorSession>
);

export default ProgrammingLanguageEditor;
