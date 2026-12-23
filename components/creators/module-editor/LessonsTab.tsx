import React from 'react';
import { ArrowDown, ArrowUp, FileText, Film, Plus, Trash2 } from 'lucide-react';
import { confirmDialog } from '../../ui/ConfirmHost';
import LocalizedMarkdownField from './LocalizedMarkdownField';
import VideoFields from './VideoFields';
import QuizEditor from '../QuizEditor';
import { Section } from '../studio/form';
import { cardCls, MoreMenu, type MenuAction } from '../studio/ui';
import { mdFor, toLocalizedMarkdown, type CreatorModuleChapter, type CreatorModuleSection } from '../../../services/creatorTypes';
import { exactText, hasText, isFallback, otherLang, pairOf, type Lang } from '../../../services/contentLang';
import { lessonState, quizLacks } from '../../../services/moduleLocalize';
import { isBilingual, LocalizedInput, MissingMark, useTr, type EditingLanguage } from './fields';

export interface LessonSelection {
  ci: number;
  si: number;
}

interface LessonsTabProps {
  chapters: CreatorModuleChapter[];
  setChapters: (change: (prev: CreatorModuleChapter[]) => CreatorModuleChapter[]) => void;
  selected: LessonSelection | null;
  onSelect: (selection: LessonSelection | null) => void;
  editing: EditingLanguage;
}

const uid = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

/* A new chapter or lesson starts with no name in either language. The names
   the editor used to put there ("New Section") were English, were saved, and
   reached learners of modules written in Arabic. */
export const newSection = (): CreatorModuleSection => ({
  id: uid('sec'),
  title: '',
  titleAr: '',
  subtitle: '',
  subtitleAr: '',
  videoId: '',
  markdownContent: { en: '', ar: '' },
});

export const newChapter = (): CreatorModuleChapter => ({ id: uid('ch'), title: '', titleAr: '', sections: [newSection()] });

/** Has anyone put work into this lesson? */
const hasWork = (s: CreatorModuleSection): boolean =>
  hasText(s.title) || hasText(s.titleAr) || hasText(s.videoId) || (s.quiz?.length ?? 0) > 0 ||
  hasText(mdFor(s.markdownContent, 'en')) || hasText(mdFor(s.markdownContent, 'ar'));

/**
 * The Lessons tab of the module editor: the outline on one side, the lesson
 * being written on the other. Everything here is in the language the editor is
 * on, and the outline marks what that language still lacks.
 */
const LessonsTab: React.FC<LessonsTabProps> = ({ chapters, setChapters, selected, onSelect, editing }) => {
  const tr = useTr();
  const { lang } = editing;
  const other = otherLang(lang);
  const bilingual = isBilingual(editing);
  const slot = lang === 'ar' ? 'titleAr' : 'title';

  const nameOfLesson = (s: CreatorModuleSection) => {
    const pair = pairOf(s.title, s.titleAr);
    return exactText(pair, lang) || exactText(pair, other) || tr('Untitled lesson', 'درس بلا عنوان');
  };
  const nameOfChapter = (c: CreatorModuleChapter, ci: number) => {
    const pair = pairOf(c.title, c.titleAr);
    return exactText(pair, lang) || exactText(pair, other) || tr(`Chapter ${ci + 1}`, `الفصل ${ci + 1}`);
  };
  /* A draft saves itself, so there is no unsaved copy to go back to. */
  const sure = (name: string, message: string) =>
    confirmDialog({
      title: tr(`Delete "${name}"?`, `حذف «${name}»؟`),
      message,
      confirmLabel: tr('Delete', 'حذف'),
      cancelLabel: tr('Keep it', 'إبقاؤه'),
    });

  /* ── Structure ── */
  const addChapter = () => {
    setChapters((prev) => [...prev, newChapter()]);
    onSelect({ ci: chapters.length, si: 0 });
  };
  const removeChapter = async (ci: number) => {
    const chapter = chapters[ci];
    if (
      chapter.sections.some(hasWork) &&
      !(await sure(nameOfChapter(chapter, ci), tr('Every lesson in this chapter goes with it.', 'ستُحذف معه كل دروسه.')))
    )
      return;
    setChapters((prev) => prev.filter((c) => c.id !== chapter.id));
    if (selected) onSelect(selected.ci === ci ? null : { ...selected, ci: selected.ci - (selected.ci > ci ? 1 : 0) });
  };
  const moveChapter = (ci: number, dir: -1 | 1) => {
    const to = ci + dir;
    if (to < 0 || to >= chapters.length) return;
    setChapters((prev) => {
      const next = [...prev];
      [next[ci], next[to]] = [next[to], next[ci]];
      return next;
    });
    if (selected?.ci === ci) onSelect({ ...selected, ci: to });
    else if (selected?.ci === to) onSelect({ ...selected, ci });
  };
  const setChapterName = (ci: number, name: string) =>
    setChapters((prev) => prev.map((c, i) => (i === ci ? { ...c, [slot]: name } : c)));

  const addSection = (ci: number) => {
    setChapters((prev) => prev.map((c, i) => (i === ci ? { ...c, sections: [...c.sections, newSection()] } : c)));
    onSelect({ ci, si: chapters[ci].sections.length });
  };
  const removeSection = async (ci: number, si: number) => {
    const section = chapters[ci].sections[si];
    if (hasWork(section) && !(await sure(nameOfLesson(section), tr('Its text, video and quiz go with it.', 'سيُحذف معه نصه والفيديو والاختبار.')))) return;
    setChapters((prev) => prev.map((c, i) => (i === ci ? { ...c, sections: c.sections.filter((s) => s.id !== section.id) } : c)));
    if (selected?.ci === ci) onSelect(selected.si === si ? null : { ci, si: selected.si - (selected.si > si ? 1 : 0) });
  };
  const moveSection = (ci: number, si: number, dir: -1 | 1) => {
    const to = si + dir;
    if (to < 0 || to >= chapters[ci].sections.length) return;
    setChapters((prev) =>
      prev.map((c, i) => {
        if (i !== ci) return c;
        const sections = [...c.sections];
        [sections[si], sections[to]] = [sections[to], sections[si]];
        return { ...c, sections };
      })
    );
    onSelect({ ci, si: to });
  };
  const updateSection = (ci: number, si: number, patch: Partial<CreatorModuleSection>) =>
    setChapters((prev) =>
      prev.map((c, i) => (i === ci ? { ...c, sections: c.sections.map((s, j) => (j === si ? { ...s, ...patch } : s)) } : c))
    );

  const order = (index: number, total: number, move: (dir: -1 | 1) => void, remove: () => Promise<void>): MenuAction[] => [
    { id: 'up', label: tr('Move up', 'نقل للأعلى'), icon: ArrowUp, disabled: index === 0, run: () => move(-1) },
    { id: 'down', label: tr('Move down', 'نقل للأسفل'), icon: ArrowDown, disabled: index === total - 1, run: () => move(1) },
    { id: 'delete', label: tr('Delete', 'حذف'), icon: Trash2, danger: true, run: remove },
  ];

  const active = selected ? chapters[selected.ci]?.sections[selected.si] : undefined;
  const missingIn = (l: Lang) => (l === 'ar' ? tr('No Arabic yet', 'بلا عربية بعد') : tr('No English yet', 'بلا إنجليزية بعد'));

  return (
    <div className="flex flex-wrap items-start gap-5">
      {/* ── Outline ── */}
      <nav
        aria-label={tr('Chapters and lessons', 'الفصول والدروس')}
        className={`${cardCls} custom-scrollbar min-w-0 flex-[1_0_250px] space-y-4 p-2.5 md:sticky md:top-[118px] md:max-h-[calc(100dvh-230px)] md:overflow-y-auto`}
      >
        {chapters.map((ch, ci) => {
          const name = pairOf(ch.title, ch.titleAr);
          return (
            <div key={ch.id}>
              <div className="flex items-center">
                <input
                  value={name[lang]}
                  onChange={(e) => setChapterName(ci, e.target.value)}
                  aria-label={tr(`Name of chapter ${ci + 1}`, `اسم الفصل ${ci + 1}`)}
                  placeholder={exactText(name, other) || tr(`Chapter ${ci + 1}`, `الفصل ${ci + 1}`)}
                  dir={lang === 'ar' ? 'rtl' : 'ltr'}
                  lang={lang}
                  // Lined up with the lessons under it, whichever way it is written.
                  style={{ textAlign: tr('left', 'right') as 'left' | 'right' }}
                  className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2.5 text-[13px] font-semibold text-[#b4bcd0] outline-none transition-colors placeholder:text-[#8592ad] hover:border-[#263248] focus:border-[#00a859]/60 focus:text-[#f3f6ff]"
                />
                <MoreMenu
                  floating
                  of={nameOfChapter(ch, ci)}
                  actions={order(ci, chapters.length, (dir) => moveChapter(ci, dir), () => removeChapter(ci))}
                />
              </div>
              {bilingual && isFallback(name, lang) && <p className="px-2.5 pb-1 text-[12px] font-medium text-[#f3a43a]">{missingIn(lang)}</p>}
              <ul>
                {ch.sections.map((s, si) => {
                  const on = selected?.ci === ci && selected?.si === si;
                  const state = bilingual ? lessonState(s, lang) : 'done';
                  const Icon = s.videoId ? Film : FileText;
                  return (
                    <li key={s.id} className={`flex items-center rounded-[10px] transition-colors ${on ? 'bg-[#1f2a3e]' : 'hover:bg-[#182235]'}`}>
                      <button
                        type="button"
                        onClick={() => onSelect({ ci, si })}
                        aria-current={on ? 'true' : undefined}
                        className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00a859]"
                      >
                        <Icon size={15} aria-hidden className={`flex-shrink-0 ${on ? 'text-[#74dfac]' : 'text-[#8592ad]'}`} />
                        <span className="min-w-0">
                          <span className={`block break-words text-sm leading-snug ${on ? 'font-semibold text-[#f3f6ff]' : 'text-[#d2d7e3]'}`}>
                            <bdi>{nameOfLesson(s)}</bdi>
                          </span>
                          {state !== 'done' && (
                            <span className="block text-[12px] font-medium text-[#f3a43a]">
                              {state === 'none' ? missingIn(lang) : lang === 'ar' ? tr('Arabic unfinished', 'العربية غير مكتملة') : tr('English unfinished', 'الإنجليزية غير مكتملة')}
                            </span>
                          )}
                        </span>
                      </button>
                      <MoreMenu floating of={nameOfLesson(s)} actions={order(si, ch.sections.length, (dir) => moveSection(ci, si, dir), () => removeSection(ci, si))} />
                    </li>
                  );
                })}
              </ul>
              <button
                type="button"
                onClick={() => addSection(ci)}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-[10px] px-2.5 text-[13px] font-medium text-[#9aa5bf] outline-none transition-colors hover:bg-[#182235] hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-[#00a859]"
              >
                <Plus size={15} aria-hidden /> {tr('Add a lesson', 'أضف درسًا')}
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={addChapter}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] border border-dashed border-[#3a475f] text-[13px] font-semibold text-[#b4bcd0] outline-none transition-colors hover:border-[#5a6b8c] hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-[#00a859]"
        >
          <Plus size={15} aria-hidden /> {tr('Add a chapter', 'أضف فصلًا')}
        </button>
      </nav>

      {/* ── The lesson being written ── */}
      <div className="min-w-0 flex-[3_1_340px] space-y-5">
        {active && selected ? (
          <LessonEditor
            key={active.id}
            section={active}
            editing={editing}
            onChange={(patch) => updateSection(selected.ci, selected.si, patch)}
          />
        ) : (
          <p className={`${cardCls} px-6 py-14 text-center text-sm text-[#9aa5bf]`}>{tr('Choose a lesson to write it.', 'اختر درسًا لتكتبه.')}</p>
        )}
      </div>
    </div>
  );
};

/* ── One lesson ── */

const LessonEditor: React.FC<{
  section: CreatorModuleSection;
  editing: EditingLanguage;
  onChange: (patch: Partial<CreatorModuleSection>) => void;
}> = ({ section, editing, onChange }) => {
  const tr = useTr();
  const { lang } = editing;
  const bilingual = isBilingual(editing);
  return (
    <>
      <Section>
        <LocalizedInput
          label={tr('Lesson title', 'عنوان الدرس')}
          value={pairOf(section.title, section.titleAr)}
          onChange={(next) => onChange({ title: next.en, titleAr: next.ar })}
          editing={editing}
          placeholder={{ en: 'What a port scan tells you', ar: 'ماذا يخبرك فحص المنافذ' }}
        />
        <LocalizedInput
          label={tr('Subtitle (optional)', 'العنوان الفرعي (اختياري)')}
          value={pairOf(section.subtitle, section.subtitleAr)}
          onChange={(next) => onChange({ subtitle: next.en, subtitleAr: next.ar })}
          editing={editing}
        />
        <VideoFields value={section} onChange={onChange} />
        <LocalizedMarkdownField
          label={tr('Lesson text', 'نص الدرس')}
          value={toLocalizedMarkdown(section.markdownContent)}
          onChange={(markdownContent) => onChange({ markdownContent })}
          editing={editing}
          placeholder={{ en: '## Heading\n\nExplain the topic here.', ar: '## عنوان الفقرة\n\nاشرح الموضوع هنا.' }}
        />
      </Section>

      <Section
        title={tr('Lesson quiz', 'اختبار الدرس')}
        action={bilingual && quizLacks(section.quiz, lang) ? <MissingMark lang={lang} /> : undefined}
        hint={
          bilingual
            ? tr(
                'Optional, and answered after the lesson. Write each question in both languages. The right answer is marked once for both.',
                'اختياري، ويُجاب عنه بعد الدرس. اكتب كل سؤال باللغتين. تُحدَّد الإجابة الصحيحة مرة واحدة لهما معًا.'
              )
            : tr('Optional, and answered after the lesson.', 'اختياري، ويُجاب عنه بعد الدرس.')
        }
      >
        <QuizEditor value={section.quiz ?? []} onChange={(quiz) => onChange({ quiz })} editing={editing} />
      </Section>
    </>
  );
};

export default LessonsTab;
