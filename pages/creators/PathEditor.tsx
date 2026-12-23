import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Award, Clock, ListChecks, Lock, Route } from 'lucide-react';
import CertificateTemplate from '../../components/certificates/CertificateTemplate';
import CoverImageUploader from '../../components/creators/CoverImageUploader';
import ExamActivity from '../../components/creators/ExamActivity';
import ExamEditor from '../../components/creators/ExamEditor';
import TagInput from '../../components/creators/TagInput';
import { LocalizedInput } from '../../components/creators/module-editor/fields';
import EditorFrame from '../../components/creators/studio/EditorFrame';
import { EditorSession, MissingItem } from '../../components/creators/studio/EditorSession';
import OrderedPicker, { type PickerRow } from '../../components/creators/studio/OrderedPicker';
import OwnerNote from '../../components/creators/studio/OwnerNote';
import { pathChecks } from '../../components/creators/studio/checks';
import { ColorField, DifficultyField, FieldRow, LinkField, NumberField, Section, TextField, Toggle } from '../../components/creators/studio/form';
import { count, hours, slugFrom } from '../../components/creators/studio/format';
import { studioType } from '../../components/creators/studio/studioTypes';
import { useStudioEditor } from '../../components/creators/studio/useStudioEditor';
import { useWritingLanguage } from '../../components/creators/studio/useWritingLanguage';
import DifficultyBadge from '../../components/ui/DifficultyBadge';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { coverImageSrc } from '../../data/fundamentalsData';
import { buildCatalogIndex, buildPathCatalog } from '../../data/pathCatalog';
import { certificateLink, type CertificateData } from '../../services/certificateService';
import { hasText, otherLang, pairOf, pickText, type Pair } from '../../services/contentLang';
import { getPathById, saveItemAsAdmin, savePath } from '../../services/creatorDataService';
import { makeCreatorMeta, statusOf, type ContentStatus, type CreatorPath, type PathStep, type PathStepKind } from '../../services/creatorTypes';
import {
  blankCertificate,
  blankExam,
  cleanExam,
  examHasContent,
  examInfoOf,
  publishProblem,
  shapeProblem,
  type PathCertificate,
  type PathExam,
} from '../../services/examService';
import { hasPerm } from '../../services/permissions';
import { stashGet, stashSet } from '../../services/studioStash';
import type { Difficulty } from '../../types';
import { SHARED_PATH_STASH, type SharedPathStash } from './sharedPathStash';

const type = studioType('path');
const newId = () => `path-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const EMPTY: Pair = { en: '', ar: '' };
const stepKey = (step: { kind: string; refId: string }) => `${step.kind}:${step.refId}`;
const STEP_ICON: Record<PathStepKind, React.ElementType> = {
  'os-module': studioType('module').icon,
  networking: studioType('networking').icon,
  'programming-module': studioType('programming').icon,
};

interface Fields {
  title: Pair;
  description: Pair;
  slug: string;
  difficulty: Difficulty;
  color: string;
  cover: string;
  estimatedHours: number;
  tags: string[];
  steps: PathStep[];
  exam: PathExam;
  certificate: PathCertificate;
}

const Editor: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { lang: ui } = useLang();
  const t = (en: string, ar: string) => (ui === 'ar' ? ar : en);
  /* Someone else's path, edited in place with its author kept. The server
     allows each write or refuses it. */
  const foreign = params.get('admin') === '1' || params.get('shared') === '1';
  const isAdmin = user?.role === 'admin';
  /* The exam and the certificate take a permission of their own, which an admin
     grants. Without it they ride along exactly as they were loaded. */
  const canExam = hasPerm(user, 'exams');

  const [fields, setFields] = useState<Fields>(() => ({
    title: EMPTY,
    description: EMPTY,
    slug: '',
    difficulty: 'Beginner',
    color: type.color,
    cover: '',
    estimatedHours: 2,
    tags: [],
    steps: [],
    exam: blankExam(),
    certificate: blankCertificate(),
  }));
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields((f) => ({ ...f, [key]: value }));

  const [tab, setTab] = useState('details');
  const [missing, setMissing] = useState(false);
  const [owner, setOwner] = useState<{ ownerId: string; ownerName: string } | null>(null);
  const [activeAttempts, setActiveAttempts] = useState<number | undefined>(undefined);
  const saved = useRef<CreatorPath | null>(null);
  const [ownId] = useState(() => id ?? newId());
  const { editing, language } = useWritingLanguage();

  /* Tidied, and left out when blank, so saving a path never looks like setting
     an exam on it. */
  const tidy = useMemo(() => cleanExam(fields.exam), [fields.exam]);
  const exam = canExam ? (examHasContent(tidy) ? tidy : undefined) : saved.current?.exam;
  const certificate = canExam
    ? fields.certificate.enabled || hasText(fields.certificate.title)
      ? { enabled: fields.certificate.enabled, title: fields.certificate.title?.trim() || undefined }
      : undefined
    : saved.current?.certificate;

  const persist = async (status: ContentStatus) => {
    /* The server refuses even a draft whose exam has a value out of range, so
       it is said here, where it can be put right. */
    const problem = canExam ? (status === 'published' ? publishProblem(exam, certificate) : shapeProblem(exam, certificate)) : null;
    if (problem) throw new Error(t(problem, 'في الاختبار النهائي قيمة غير مقبولة. صحّحها ليُحفظ المسار.'));

    const before = saved.current;
    const author = user?.displayName || 'CyberKhana';
    const path: CreatorPath = {
      ...(before ?? {}),
      ...(before
        ? { isCreatorContent: true as const, authorName: before.authorName || author, createdAt: before.createdAt }
        : makeCreatorMeta(status, author)),
      id: ownId,
      slug: fields.slug.trim() || slugFrom(fields.title.en) || ownId,
      title: fields.title,
      description: fields.description,
      difficulty: fields.difficulty,
      color: fields.color,
      coverImage: fields.cover || undefined,
      tags: fields.tags,
      estimatedHours: fields.estimatedHours,
      steps: fields.steps,
      exam,
      certificate,
      status,
      isPublished: status === 'published',
      updatedAt: new Date().toISOString(),
    };
    if (owner) {
      await saveItemAsAdmin(owner.ownerId, 'paths', path);
      const stash: SharedPathStash = { id: ownId, ...owner, path };
      stashSet(SHARED_PATH_STASH, JSON.stringify(stash));
      saved.current = path;
      return { updatedAt: path.updatedAt };
    }
    savePath(path);
    saved.current = getPathById(ownId) ?? path;
    return { updatedAt: saved.current.updatedAt, path: id ? undefined : `/creators/paths/edit/${ownId}` };
  };

  const editor = useStudioEditor({
    snapshot: JSON.stringify(fields),
    restore: (text) => setFields((f) => ({ ...f, ...(JSON.parse(text) as Partial<Fields>) })),
    persist,
    existing: !!id,
    worthKeeping: hasText(fields.title.en) || hasText(fields.title.ar) || fields.steps.length > 0 || examHasContent(tidy),
    remote: !!owner,
    stored: owner ? null : { bucket: 'paths', key: ownId },
    heldKey: `${owner ? `${owner.ownerId}:` : ''}path:${ownId}`,
  });

  useEffect(() => {
    if (!id || saved.current) return;
    let path = foreign ? undefined : getPathById(id);
    if (foreign) {
      try {
        const stash = JSON.parse(stashGet(SHARED_PATH_STASH) ?? 'null') as SharedPathStash | null;
        if (stash?.id === id && stash.path) {
          path = stash.path;
          setOwner({ ownerId: stash.ownerId, ownerName: stash.ownerName });
        }
      } catch {
        /* nothing usable was handed over: said below */
      }
    }
    if (!path) {
      setMissing(true);
      return;
    }
    saved.current = path;
    setFields({
      title: pairOf(path.title.en, path.title.ar),
      description: pairOf(path.description?.en, path.description?.ar),
      slug: path.slug,
      difficulty: path.difficulty,
      color: path.color || type.color,
      cover: path.coverImage ?? '',
      estimatedHours: path.estimatedHours,
      tags: path.tags ?? [],
      steps: path.steps ?? [],
      exam: path.exam ?? blankExam(),
      certificate: path.certificate ?? blankCertificate(),
    });
    editor.loaded({ status: statusOf(path), updatedAt: path.updatedAt ?? '' });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* A step is stored with its English title, whichever language it was picked
     in, and shown in the reader's own. */
  const stored = useMemo(() => buildCatalogIndex('en'), []);
  const catalog = useMemo(() => buildPathCatalog(ui), [ui]);
  const named = useMemo(() => new Map(catalog.flatMap((g) => g.items).map((item) => [stepKey(item), item])), [catalog]);

  const taskPrompts = useMemo(() => {
    const prompts = new Map<string, string>();
    for (const section of fields.exam.sections) {
      for (const version of section.versions) for (const task of version.tasks) prompts.set(task.id, task.prompt);
    }
    return prompts;
  }, [fields.exam]);

  if (missing) return <MissingItem type={type} foreign={foreign} />;

  const { title, description, steps, color } = fields;
  const { lang } = editing;
  const live = editor.status === 'published';

  const rowOf = (step: PathStep): PickerRow => {
    const key = stepKey(step);
    const at = named.get(key);
    return {
      key,
      icon: STEP_ICON[step.kind] ?? Route,
      color: step.accent || type.color,
      title: at?.title ?? step.title,
      detail: at?.subtitle ?? step.subtitle,
      note: at ? undefined : t("Hidden until it's published", 'مخفية حتى تُنشر'),
    };
  };
  const visible = steps.filter((step) => stored.has(stepKey(step)));
  const inPreview = lang === ui ? named : buildCatalogIndex(lang);

  /* What the sheet will look like for this path, with a made-up holder. */
  const now = new Date().toISOString();
  const sample: CertificateData = {
    code: '0'.repeat(32),
    name: 'Sara Al-Hashimi',
    username: user?.username ?? 'sara',
    university: null,
    pathTitle: fields.certificate.title?.trim() || title.en || 'Your learning path',
    difficulty: fields.difficulty,
    stepCount: steps.length,
    lessonCount: 0,
    hours: Math.max(1, Math.round(fields.estimatedHours)),
    syllabus: steps.map((s) => s.title),
    practical: examInfoOf(cleanExam({ ...fields.exam, enabled: true }))?.practical === true,
    distinction: false,
    pathCompletedAt: now,
    issuedAt: now,
    revoked: false,
  };

  return (
    <EditorFrame
      editor={editor}
      type={type}
      title={pickText(title, ui)}
      untitled={t('New learning path', 'مسار تعليمي جديد')}
      tabs={[
        { id: 'details', label: t('Details', 'التفاصيل') },
        { id: 'steps', label: t('Steps', 'الخطوات') },
        { id: 'exam', label: t('Exam and certificate', 'الاختبار والشهادة') },
      ]}
      tab={tab}
      onTab={setTab}
      checks={pathChecks(
        { titleEn: title.en, titleAr: title.ar, steps: steps.length, hiddenSteps: steps.length - visible.length, exam, certificate },
        ui
      )}
      language={language}
      preview={
        tab === 'exam'
          ? undefined
          : {
              lang,
              borrowed: !hasText(title[lang]) && hasText(title[otherLang(lang)]),
              body: (
                <>
                  <div className="flex items-start gap-4">
                    {fields.cover ? (
                      <img src={coverImageSrc(fields.cover)} alt="" className="h-14 w-14 flex-shrink-0 rounded-xl object-cover" />
                    ) : (
                      <span
                        className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-xl border"
                        style={{ color, borderColor: `${color}40`, backgroundColor: `${color}14` }}
                      >
                        <Route size={24} aria-hidden />
                      </span>
                    )}
                    <p className="min-w-0 break-words pt-1 text-[22px] font-bold leading-snug text-[#f3f6ff]">
                      {pickText(title, lang) || <span className="text-[#8592ad]">{t('Untitled path', 'مسار بلا عنوان')}</span>}
                    </p>
                  </div>
                  {pickText(description, lang) && <p className="mt-4 text-sm leading-relaxed text-[#b4bcd0]">{pickText(description, lang)}</p>}
                  <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-[#9aa5bf]">
                    <DifficultyBadge difficulty={fields.difficulty} />
                    <span className="inline-flex items-center gap-1.5">
                      <ListChecks size={15} aria-hidden /> {count(visible.length, 'step', lang)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock size={15} aria-hidden /> {hours(fields.estimatedHours, lang)}
                    </span>
                  </p>
                  {visible.length === 0 && !exam?.enabled ? (
                    <p className="mt-6 text-sm text-[#9aa5bf]">{t('Its steps will show here.', 'ستظهر خطواته هنا.')}</p>
                  ) : (
                    <ol className="mt-6 space-y-1">
                      {visible.map((step, i) => (
                        <li key={stepKey(step)} className="flex min-h-[48px] items-center gap-3.5">
                          <span aria-hidden className="flex h-[34px] w-[34px] flex-shrink-0 items-center justify-center rounded-full border border-[#3a475f] text-sm font-semibold text-[#f3f6ff]">
                            {i + 1}
                          </span>
                          <span className="min-w-0 break-words text-sm font-medium text-[#f3f6ff]">
                            <bdi>{inPreview.get(stepKey(step))?.title ?? step.title}</bdi>
                          </span>
                        </li>
                      ))}
                      {exam?.enabled && (
                        <li className="flex min-h-[48px] items-center gap-3.5">
                          <span aria-hidden className="flex h-[34px] w-[34px] flex-shrink-0 items-center justify-center rounded-full border border-[#1c5a40] bg-[#10271f] text-[#74dfac]">
                            <Award size={17} />
                          </span>
                          <span className="text-sm font-medium text-[#f3f6ff]">
                            {certificate?.enabled
                              ? lang === 'ar'
                                ? 'الاختبار النهائي والشهادة'
                                : 'Final exam and certificate'
                              : lang === 'ar'
                                ? 'الاختبار النهائي'
                                : 'Final exam'}
                          </span>
                        </li>
                      )}
                    </ol>
                  )}
                </>
              ),
            }
      }
      learnerHref={saved.current?.slug ? `#/paths/${saved.current.slug}` : undefined}
      notice={<OwnerNote owner={owner} what={{ en: 'path', ar: 'مسارًا' }} />}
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
            placeholder={{ en: 'SOC Analyst Track', ar: 'مسار محلل مركز العمليات الأمنية' }}
          />
          <LocalizedInput
            label={t('Description', 'الوصف')}
            value={description}
            onChange={(v) => set('description', v)}
            editing={editing}
            multiline
            placeholder={{ en: 'What a learner can do by the end of it', ar: 'ما الذي سيتمكن منه المتعلم في نهايته' }}
          />
          <FieldRow>
            <DifficultyField value={fields.difficulty} onChange={(v) => set('difficulty', v)} />
            <NumberField label={t('Hours', 'الساعات')} value={fields.estimatedHours} onChange={(v) => set('estimatedHours', v)} min={0.5} step={0.5} />
            <ColorField label={t('Accent colour', 'اللون')} value={color} onChange={(v) => set('color', v)} />
          </FieldRow>
          <LinkField value={fields.slug} onChange={(v) => set('slug', v)} prefix="/paths/" />
          <TagInput value={fields.tags} onChange={(v) => set('tags', v)} label={t('Tags', 'الوسوم')} />
          <CoverImageUploader value={fields.cover} onChange={(v) => set('cover', v)} accent={color} shownOn={t('the path card', 'بطاقة المسار')} />
        </Section>
      )}

      {tab === 'steps' && (
        <OrderedPicker
          title={t('Steps', 'الخطوات')}
          hint={t('Learners take these in order.', 'يأخذها المتعلمون بهذا الترتيب.')}
          empty={t('No steps yet. Add some from the list below.', 'لا خطوات بعد. أضف من القائمة أدناه.')}
          picked={steps.map(rowOf)}
          onChange={(keys) =>
            setFields((f) => {
              const have = new Map(f.steps.map((s) => [stepKey(s), s]));
              return { ...f, steps: keys.flatMap((key) => have.get(key) ?? stored.get(key) ?? []) };
            })
          }
          addTitle={t('Add content', 'أضف محتوى')}
          searchLabel={t('Search published content', 'ابحث في المحتوى المنشور')}
          groups={catalog.map((group) => ({ label: group.label, rows: group.items.map(rowOf) }))}
          nothing={t('Nothing is published yet, so there is nothing to add.', 'لا محتوى منشور بعد، فلا شيء لإضافته.')}
        />
      )}

      {tab === 'exam' &&
        (canExam ? (
          <>
            <Section>
              <ExamEditor
                value={fields.exam}
                onChange={(v) => set('exam', v)}
                steps={steps}
                isAdmin={isAdmin}
                problem={publishProblem(tidy, fields.certificate)}
                activeAttempts={activeAttempts}
                editing={editing}
              />
            </Section>
            <Section
              title={t('Certificate of achievement', 'شهادة الإنجاز')}
              hint={t(
                'Awarded to learners who pass the final exam, with a public page anyone can open to check it.',
                'تُمنح لمن ينجح في الاختبار النهائي، ولها صفحة عامة يستطيع أي شخص فتحها للتحقق منها.'
              )}
              action={
                <Toggle
                  label={t('Certificate of achievement', 'شهادة الإنجاز')}
                  on={fields.certificate.enabled}
                  onChange={(enabled) => setFields((f) => ({ ...f, certificate: { ...f.certificate, enabled } }))}
                />
              }
            >
              {fields.certificate.enabled && (
                <>
                  <TextField
                    label={t('Title printed on the certificate', 'العنوان المطبوع على الشهادة')}
                    value={fields.certificate.title ?? ''}
                    onChange={(v) => setFields((f) => ({ ...f, certificate: { ...f.certificate, title: v.slice(0, 160) } }))}
                    placeholder={title.en || t('The English title of the path', 'عنوان المسار بالإنجليزية')}
                    dir="ltr"
                    problem={fields.exam.enabled ? undefined : t('Switch the final exam on first: passing it is what earns this.', 'فعّل الاختبار النهائي أولًا، فالنجاح فيه هو ما يمنح الشهادة.')}
                    hint={t(
                      'Leave it empty to print the English title of the path. The certificate is in English for everyone.',
                      'اتركه فارغًا لطباعة عنوان المسار بالإنجليزية. الشهادة بالإنجليزية للجميع.'
                    )}
                  />
                  <figure>
                    <div className="overflow-hidden rounded-xl border border-[#263248]">
                      <CertificateTemplate certificate={sample} verifyUrl={certificateLink(sample.code)} printable={false} />
                    </div>
                    <figcaption className="mt-2 text-[13px] leading-relaxed text-[#8592ad]">
                      {t(
                        'A sample. The real one has the name its holder confirms, the date, and a code of its own.',
                        'هذه عينة. تحمل الشهادة الفعلية الاسم الذي يؤكده حاملها والتاريخ ورمزًا خاصًا بها.'
                      )}
                    </figcaption>
                  </figure>
                </>
              )}
            </Section>
            {saved.current?.exam?.enabled && (
              <ExamActivity
                pathId={ownId}
                ownerId={owner?.ownerId}
                isAdmin={isAdmin}
                prompts={taskPrompts}
                onStats={(stats) => setActiveAttempts(stats.attempts.active)}
              />
            )}
          </>
        ) : (
          <Section>
            <div className="flex items-start gap-3.5">
              <Lock size={18} aria-hidden className="mt-0.5 flex-shrink-0 text-[#9aa5bf]" />
              <div className="min-w-0 text-sm leading-relaxed text-[#b4bcd0]">
                <h2 className="text-base font-semibold text-[#f3f6ff]">{t('Final exam and certificate', 'الاختبار النهائي والشهادة')}</h2>
                <p className="mt-1">
                  {saved.current?.exam?.enabled
                    ? t(
                        'This path has a final exam, and it stays exactly as it is. Changing it takes the "Exams and certificates" permission, which an admin grants.',
                        'لهذا المسار اختبار نهائي، ويبقى كما هو تمامًا. تعديله يتطلب صلاحية «الاختبارات والشهادات» التي يمنحها المشرف.'
                      )
                    : t(
                        'A path can end in a final exam that awards a certificate. Setting one takes the "Exams and certificates" permission, which an admin grants.',
                        'يمكن أن ينتهي المسار باختبار نهائي يمنح شهادة. إعداده يتطلب صلاحية «الاختبارات والشهادات» التي يمنحها المشرف.'
                      )}
                </p>
              </div>
            </div>
          </Section>
        ))}
    </EditorFrame>
  );
};

const PathEditor: React.FC = () => (
  <EditorSession>
    <Editor />
  </EditorSession>
);

export default PathEditor;
