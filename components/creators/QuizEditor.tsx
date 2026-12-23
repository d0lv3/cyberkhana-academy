import React from 'react';
import { Plus, Trash2, CheckCircle2, Circle, Keyboard, ListChecks } from 'lucide-react';
import type { LocalizedQuizQuestion, QuizKind } from '../../services/creatorTypes';
import { answerMask } from '../../data/linuxQuizData';
import { useLang } from '../../contexts/LangContext';
import { hasText, otherLang, type Lang } from '../../services/contentLang';
import { fieldCls, MissingMark, Reference, type EditingLanguage } from './module-editor/fields';

interface QuizEditorProps {
  value: LocalizedQuizQuestion[];
  onChange: (quiz: LocalizedQuizQuestion[]) => void;
  /** The language being written, when the quiz belongs to something written in
   *  two (services/contentLang.ts). Left out, the quiz is written once, in the
   *  first slot, the way a networking lesson's still is. */
  editing?: EditingLanguage;
}

const inputCls = fieldCls;

/** A round-cornered button holding one icon. */
const iconCls =
  'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-[#9aa5bf] outline-none transition-colors hover:bg-red-500/10 hover:text-[#ff9a9a] focus-visible:ring-2 focus-visible:ring-[#00a859] disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-[#9aa5bf] touch:h-11 touch:w-11';

const MAX_OPTIONS = 6;

const KINDS: { value: QuizKind; label: string; labelAr: string; icon: React.ElementType }[] = [
  { value: 'mcq', label: 'MCQ', labelAr: 'اختيار من متعدد', icon: ListChecks },
  { value: 'text', label: 'Written answer', labelAr: 'إجابة مكتوبة', icon: Keyboard },
];

/** Drop blank questions and options, keeping the right answer on the option it
 *  was marked on. A question or an option counts as written when either
 *  language has it, and the two lists of options stay in step. A written-answer
 *  question is kept on its answer alone: options it may have carried before
 *  the author switched its kind are dropped with it. */
export function cleanQuiz(quiz?: LocalizedQuizQuestion[]): LocalizedQuizQuestion[] {
  if (!quiz) return [];
  const cleaned: LocalizedQuizQuestion[] = [];
  for (const q of quiz) {
    const question = q.question.trim();
    const questionAr = (q.questionAr ?? '').trim();
    if (!question && !questionAr) continue;
    const wording = { question, ...(questionAr ? { questionAr } : {}) };

    if (q.kind === 'text') {
      const answer = (q.answer ?? '').trim();
      const answerAr = (q.answerAr ?? '').trim();
      if (!answer && !answerAr) continue;
      cleaned.push({ ...wording, kind: 'text', answer, ...(answerAr ? { answerAr } : {}), options: [], correctIndex: 0 });
      continue;
    }

    const rows = q.options
      .map((option, i) => ({ en: option.trim(), ar: (q.optionsAr?.[i] ?? '').trim(), wasCorrect: i === q.correctIndex }))
      .filter((row) => row.en || row.ar);
    if (rows.length < 2) continue;
    const correctIndex = Math.max(0, rows.findIndex((row) => row.wasCorrect));
    cleaned.push({
      ...wording,
      kind: 'mcq',
      options: rows.map((row) => row.en),
      ...(rows.some((row) => row.ar) ? { optionsAr: rows.map((row) => row.ar) } : {}),
      correctIndex,
    });
  }
  return cleaned;
}

/**
 * Authoring UI for an end-of-section quiz.
 *
 * A question is asked one of two ways, chosen per question:
 *   MCQ            — a prompt, 2–6 options and exactly one correct answer. The
 *                    student-side runner shuffles options per attempt, so the
 *                    order they are written in here is free.
 *   Written answer — a prompt and the answer itself, typed out by the student
 *                    and marked case-insensitively.
 *
 * In a module written in two languages the wording is written once per
 * language, in the language the editor is on. Which option is right is said
 * once, for both, and a written answer is accepted in either.
 */
const QuizEditor: React.FC<QuizEditorProps> = ({ value, onChange, editing }) => {
  const { isArabic } = useLang();
  const quiz = value ?? [];
  const lang: Lang = editing?.lang ?? 'en';
  const other = otherLang(lang);
  const bilingual = !!editing && editing.languages.length === 2;
  const compare = bilingual && !!editing?.compare;
  const arabicSlot = lang === 'ar';
  // The interface language decides the Studio's own words. What the creator
  // types follows the language being written, when there is one.
  const typed = editing ? { dir: arabicSlot ? ('rtl' as const) : ('ltr' as const), lang } : { dir: 'auto' as const };

  const addQuestion = () =>
    onChange([...quiz, { question: '', kind: 'mcq', options: ['', ''], correctIndex: 0 }]);

  /* Switching kind keeps whatever the other kind had written, so flipping to
     see the alternative and back does not cost the author their work. */
  const setKind = (qi: number, kind: QuizKind) =>
    onChange(quiz.map((q, i) => (i === qi ? { ...q, kind } : q)));

  const updateQuestion = (qi: number, patch: Partial<LocalizedQuizQuestion>) =>
    onChange(quiz.map((q, i) => (i === qi ? { ...q, ...patch } : q)));

  const removeQuestion = (qi: number) => onChange(quiz.filter((_, i) => i !== qi));

  /** The Arabic options of a question, padded to line up with the English. */
  const arabicOptions = (q: LocalizedQuizQuestion): string[] => q.options.map((_, i) => q.optionsAr?.[i] ?? '');

  const addOption = (qi: number) =>
    onChange(
      quiz.map((q, i) =>
        i === qi && q.options.length < MAX_OPTIONS
          ? { ...q, options: [...q.options, ''], ...(q.optionsAr ? { optionsAr: [...arabicOptions(q), ''] } : {}) }
          : q
      )
    );

  const updateOption = (qi: number, oi: number, val: string) =>
    onChange(
      quiz.map((q, i) => {
        if (i !== qi) return q;
        if (arabicSlot) return { ...q, optionsAr: arabicOptions(q).map((o, j) => (j === oi ? val : o)) };
        return { ...q, options: q.options.map((o, j) => (j === oi ? val : o)) };
      })
    );

  const removeOption = (qi: number, oi: number) =>
    onChange(
      quiz.map((q, i) => {
        if (i !== qi || q.options.length <= 2) return q;
        const options = q.options.filter((_, j) => j !== oi);
        let correctIndex = q.correctIndex;
        if (oi === q.correctIndex) correctIndex = 0;
        else if (oi < q.correctIndex) correctIndex -= 1;
        return {
          ...q,
          options,
          ...(q.optionsAr ? { optionsAr: arabicOptions(q).filter((_, j) => j !== oi) } : {}),
          correctIndex,
        };
      })
    );

  const setCorrect = (qi: number, oi: number) =>
    onChange(quiz.map((q, i) => (i === qi ? { ...q, correctIndex: oi } : q)));

  return (
    <div className="space-y-4">
      {quiz.length === 0 ? (
        <p className="text-sm text-[#9aa5bf]">{isArabic ? 'لا يوجد اختبار في هذا الدرس بعد.' : 'No quiz on this lesson yet.'}</p>
      ) : (
        quiz.map((q, qi) => {
          const kind: QuizKind = q.kind === 'text' ? 'text' : 'mcq';
          const prompt = (arabicSlot ? q.questionAr : q.question) ?? '';
          const promptOther = (arabicSlot ? q.question : q.questionAr) ?? '';
          const answer = (arabicSlot ? q.answerAr : q.answer) ?? '';
          const answerOther = (arabicSlot ? q.answer : q.answerAr) ?? '';
          const mask = answerMask({ answer: answer || answerOther });
          const options = arabicSlot ? arabicOptions(q) : q.options;
          const optionsOther = arabicSlot ? q.options : arabicOptions(q);
          return (
          <div key={qi} className="rounded-lg border border-[#263248] bg-[#0d1117] p-3.5" dir={isArabic ? 'rtl' : 'ltr'}>
            <div className="flex items-start gap-2 mb-3">
              <span className="mt-3 w-5 flex-shrink-0 text-[13px] font-semibold text-[#9aa5bf]">
                {isArabic ? 'س' : 'Q'}{qi + 1}
              </span>
              <div className="min-w-0 flex-1">
                <input
                  value={prompt}
                  aria-label={isArabic ? `السؤال ${qi + 1}` : `Question ${qi + 1}`}
                  onChange={(e) => updateQuestion(qi, arabicSlot ? { questionAr: e.target.value } : { question: e.target.value })}
                  placeholder={
                    bilingual && !compare && hasText(promptOther) ? promptOther : isArabic ? 'نص السؤال…' : 'Question prompt…'
                  }
                  {...typed}
                  className={inputCls}
                />
                {bilingual && !hasText(prompt) && hasText(promptOther) && !compare && (
                  <div className="mt-1.5"><MissingMark lang={lang} /></div>
                )}
                {compare && (
                  <Reference
                    text={promptOther}
                    lang={other}
                    onCopy={hasText(prompt) ? undefined : () => updateQuestion(qi, arabicSlot ? { questionAr: promptOther } : { question: promptOther })}
                  />
                )}
              </div>
              <button
                type="button"
                onClick={() => removeQuestion(qi)}
                className={`mt-1 ${iconCls}`}
                title={isArabic ? 'حذف السؤال' : 'Remove question'}
                aria-label={isArabic ? 'حذف السؤال' : 'Remove question'}
              >
                <Trash2 size={16} aria-hidden />
              </button>
            </div>

            {/* How this one is asked. Per question, not per quiz: a section can
                mix a couple of recall questions in among the options. */}
            <div role="group"
              aria-label={isArabic ? 'طريقة السؤال' : 'How it is asked'}
              className="mb-3 flex flex-wrap items-center gap-1.5 ps-7">
              {KINDS.map(({ value, label, labelAr, icon: KindIcon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setKind(qi, value)}
                  aria-pressed={kind === value}
                  className={`inline-flex min-h-[36px] items-center gap-2 rounded-lg border px-3 text-[13px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#00a859] touch:min-h-[44px] ${
                    kind === value
                      ? 'border-[#00a859]/45 bg-[#10271f] text-[#74dfac]'
                      : 'border-[#263248] bg-[#0a0f18] text-[#9aa5bf] hover:text-[#d2d7e3]'
                  }`}
                >
                  <KindIcon size={15} aria-hidden /> {isArabic ? labelAr : label}
                </button>
              ))}
            </div>

            {kind === 'text' ? (
              <div className="space-y-1.5 ps-7">
                <input
                  value={answer}
                  aria-label={isArabic ? `إجابة السؤال ${qi + 1}` : `Answer to question ${qi + 1}`}
                  onChange={(e) => updateQuestion(qi, arabicSlot ? { answerAr: e.target.value } : { answer: e.target.value })}
                  placeholder={isArabic ? 'الإجابة، مثل: مرحبًا بالعالم' : 'The answer, e.g. Hello World'}
                  {...typed}
                  className={`${inputCls} ${answer.trim() ? 'border-[#00a859]/40' : ''}`}
                />
                {compare && <Reference text={answerOther} lang={other} mono />}
                <p className="text-[13px] leading-relaxed text-[#8592ad]">
                  {isArabic
                    ? 'لا تؤثر حالة الأحرف الإنجليزية أو المسافات الزائدة في التصحيح؛ مثلًا تُقبل “hello world” بدل “Hello World”.'
                    : 'Marked case-insensitively, and extra spaces are ignored, so “hello world” passes for “Hello World”.'}
                  {bilingual && (
                    <>
                      {' '}
                      {isArabic
                        ? 'تُقبل الإجابة بأي من اللغتين، فيكفي أن تكتبها بإحداهما إن كانت واحدة فيهما.'
                        : 'An answer in either language is accepted, so one is enough when it reads the same in both.'}
                    </>
                  )}
                  {mask && (
                    <>
                      {' '}{isArabic ? 'يرى الطالب ' : 'The student sees '}
                      <span className="font-mono text-[#9aa5bf]" dir="ltr">{mask}</span>
                      {isArabic ? ' تلميحًا في خانة الإجابة الفارغة.' : ' in the empty box as a hint.'}
                    </>
                  )}
                </p>
              </div>
            ) : (
            <div className="space-y-1.5 ps-7">
              {options.map((opt, oi) => {
                const correct = oi === q.correctIndex;
                const optOther = optionsOther[oi] ?? '';
                return (
                  <div key={oi}>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCorrect(qi, oi)}
                        title={correct ? (isArabic ? 'الإجابة الصحيحة' : 'Correct answer') : (isArabic ? 'تحديد إجابة صحيحة' : 'Mark as correct')}
                        aria-label={correct ? (isArabic ? 'الإجابة الصحيحة' : 'Correct answer') : (isArabic ? 'تحديد إجابة صحيحة' : 'Mark as correct')}
                        aria-pressed={correct}
                        className={`-mx-1.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#00a859] touch:h-11 touch:w-11 ${
                          correct ? 'text-[#2fbf7d]' : 'text-[#8592ad] hover:text-[#d2d7e3]'
                        }`}
                      >
                        {correct ? <CheckCircle2 size={20} aria-hidden /> : <Circle size={20} aria-hidden />}
                      </button>
                      <input
                        value={opt}
                        aria-label={isArabic ? `السؤال ${qi + 1}، الخيار ${oi + 1}` : `Question ${qi + 1}, option ${oi + 1}`}
                        onChange={(e) => updateOption(qi, oi, e.target.value)}
                        placeholder={
                          bilingual && !compare && hasText(optOther) ? optOther : isArabic ? `الخيار ${oi + 1}` : `Option ${oi + 1}`
                        }
                        {...typed}
                        className={`${inputCls} flex-1 ${correct ? 'border-[#00a859]/40' : ''}`}
                      />
                      <button
                        type="button"
                        onClick={() => removeOption(qi, oi)}
                        disabled={q.options.length <= 2}
                        className={iconCls}
                        title={isArabic ? 'حذف الخيار' : 'Remove option'}
                        aria-label={isArabic ? 'حذف الخيار' : 'Remove option'}
                      >
                        <Trash2 size={16} aria-hidden />
                      </button>
                    </div>
                    {compare && (
                      <div className="ps-[26px] pe-9">
                        <Reference text={optOther} lang={other} onCopy={hasText(opt) ? undefined : () => updateOption(qi, oi, optOther)} />
                      </div>
                    )}
                  </div>
                );
              })}

              {q.options.length < MAX_OPTIONS && (
                <button
                  type="button"
                  onClick={() => addOption(qi)}
                  className="flex min-h-[40px] items-center gap-2 rounded-lg px-2 text-[13px] font-semibold text-[#9aa5bf] outline-none transition-colors hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-[#00a859] touch:min-h-[44px]"
                >
                  <Plus size={15} aria-hidden /> {isArabic ? 'إضافة خيار' : 'Add option'}
                </button>
              )}
            </div>
            )}
          </div>
          );
        })
      )}

      <button
        type="button"
        onClick={addQuestion}
        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] border border-dashed border-[#3a475f] text-[13px] font-semibold text-[#b4bcd0] outline-none transition-colors hover:border-[#5a6b8c] hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-[#00a859]"
      >
        <Plus size={15} aria-hidden /> {isArabic ? 'أضف سؤالًا' : 'Add a question'}
      </button>
    </div>
  );
};

export default QuizEditor;
