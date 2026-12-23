import React, { useId } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, CircleDashed, Plus, Trash2, XCircle } from 'lucide-react';
import type { TestCase } from '../../../data/programming/types';
import { fieldCls, labelCls, useTr } from '../module-editor/fields';
import { btnSecond } from './ui';

/** What came of running the solution on one test. */
export interface TestOutcome {
  passed: boolean;
  /** What it printed, or why it stopped. */
  got: string;
}

const uid = () => `tc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const rowBtn =
  'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-[#9aa5bf] outline-none transition-colors hover:bg-[#182235] hover:text-[#f3f6ff] focus-visible:ring-2 focus-visible:ring-[#00a859] disabled:opacity-25 disabled:hover:bg-transparent touch:h-11 touch:w-11';
const MAX_ITEMS = 20;

function moved<T>(list: T[], index: number, by: -1 | 1): T[] {
  const next = [...list];
  [next[index], next[index + by]] = [next[index + by], next[index]];
  return next;
}

const RowTools: React.FC<{ index: number; total: number; name: string; onMove: (by: -1 | 1) => void; onRemove: () => void }> = ({
  index,
  total,
  name,
  onMove,
  onRemove,
}) => {
  const tr = useTr();
  return (
    <span className="flex flex-shrink-0">
      <button type="button" disabled={index === 0} onClick={() => onMove(-1)} aria-label={tr(`Move ${name} up`, `نقل ${name} للأعلى`)} className={rowBtn}>
        <ArrowUp size={16} aria-hidden />
      </button>
      <button type="button" disabled={index === total - 1} onClick={() => onMove(1)} aria-label={tr(`Move ${name} down`, `نقل ${name} للأسفل`)} className={rowBtn}>
        <ArrowDown size={16} aria-hidden />
      </button>
      <button type="button" onClick={onRemove} aria-label={tr(`Delete ${name}`, `حذف ${name}`)} className={`${rowBtn} hover:!text-[#ff9a9a]`}>
        <Trash2 size={16} aria-hidden />
      </button>
    </span>
  );
};

/** The tests a challenge is marked on: what goes in, what has to come out, and
 *  what its own solution made of it. */
export const TestList: React.FC<{
  tests: TestCase[];
  onChange: (tests: TestCase[]) => void;
  /** By test id. Empty until the solution has been run as it stands. */
  outcomes: Record<string, TestOutcome>;
}> = ({ tests, onChange, outcomes }) => {
  const tr = useTr();
  const id = useId();
  const set = (index: number, patch: Partial<TestCase>) => onChange(tests.map((test, i) => (i === index ? { ...test, ...patch } : test)));
  return (
    <div className="space-y-3">
      {tests.map((test, index) => {
        const outcome = outcomes[test.id];
        const name = tr(`test ${index + 1}`, `الاختبار ${index + 1}`);
        const at = `${id}-${test.id}`;
        return (
          <section
            key={test.id}
            aria-label={name}
            className={`rounded-xl border bg-[#0d1420] p-3.5 ${outcome && !outcome.passed ? 'border-red-500/40' : 'border-[#263248]'}`}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="flex items-center gap-2 text-sm font-semibold text-[#f3f6ff]">
                {tr(`Test ${index + 1}`, `الاختبار ${index + 1}`)}
                <span
                  className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${
                    !outcome ? 'text-[#8592ad]' : outcome.passed ? 'text-[#74dfac]' : 'text-[#ff9a9a]'
                  }`}
                >
                  {!outcome ? <CircleDashed size={15} aria-hidden /> : outcome.passed ? <CheckCircle2 size={15} aria-hidden /> : <XCircle size={15} aria-hidden />}
                  {!outcome ? tr('Not run', 'لم يُشغَّل') : outcome.passed ? tr('Passes', 'ينجح') : tr('Fails', 'يفشل')}
                </span>
              </p>
              <RowTools
                index={index}
                total={tests.length}
                name={name}
                onMove={(by) => onChange(moved(tests, index, by))}
                onRemove={() => onChange(tests.filter((_, i) => i !== index))}
              />
            </div>
            <label htmlFor={`${at}-what`} className={`${labelCls} mb-1.5`}>
              {tr('What it checks', 'ما الذي يتحقق منه')}
            </label>
            <input
              id={`${at}-what`}
              type="text"
              dir="auto"
              value={test.description}
              onChange={(e) => set(index, { description: e.target.value })}
              placeholder={tr('Capital letters count too', 'الأحرف الكبيرة تُحسب أيضًا')}
              className={fieldCls}
            />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <label htmlFor={`${at}-in`} className={`${labelCls} mb-1.5`}>
                  {tr('Input (optional)', 'المدخلات (اختيارية)')}
                </label>
                <textarea
                  id={`${at}-in`}
                  dir="ltr"
                  rows={2}
                  spellCheck={false}
                  value={test.input ?? ''}
                  onChange={(e) => set(index, { input: e.target.value })}
                  placeholder={tr('One value per line', 'قيمة في كل سطر')}
                  className={`${fieldCls} resize-y font-mono !text-[13px] leading-relaxed`}
                />
              </div>
              <div className="min-w-0">
                <label htmlFor={`${at}-out`} className={`${labelCls} mb-1.5`}>
                  {tr('Expected output', 'المخرجات المتوقعة')}
                </label>
                <textarea
                  id={`${at}-out`}
                  dir="ltr"
                  rows={2}
                  spellCheck={false}
                  value={test.expectedOutput}
                  onChange={(e) => set(index, { expectedOutput: e.target.value })}
                  placeholder={tr('Exactly as it should be printed', 'كما يجب أن تُطبع تمامًا')}
                  className={`${fieldCls} resize-y font-mono !text-[13px] leading-relaxed`}
                />
              </div>
            </div>
            {outcome && !outcome.passed && (
              <div className="mt-3">
                <p className="text-[13px] font-semibold text-[#ff9a9a]">{tr('What the solution gave', 'ما أعطاه الحل')}</p>
                <pre
                  dir="ltr"
                  className="custom-scrollbar mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-[10px] border border-red-500/25 bg-red-500/[0.07] px-3.5 py-2.5 font-mono text-[13px] leading-relaxed text-[#ffd0d0]"
                >
                  {outcome.got || tr('Nothing was printed', 'لم يُطبع شيء')}
                </pre>
              </div>
            )}
          </section>
        );
      })}
      {tests.length < MAX_ITEMS && (
        <button type="button" onClick={() => onChange([...tests, { id: uid(), description: '', input: '', expectedOutput: '' }])} className={btnSecond}>
          <Plus size={16} aria-hidden /> {tr('Add a test', 'أضف اختبارًا')}
        </button>
      )}
    </div>
  );
};

/** Hints, handed out one at a time in this order. */
export const HintList: React.FC<{ hints: string[]; onChange: (hints: string[]) => void }> = ({ hints, onChange }) => {
  const tr = useTr();
  return (
    <div className="space-y-3">
      {hints.map((hint, index) => {
        const name = tr(`hint ${index + 1}`, `التلميح ${index + 1}`);
        return (
          <div key={index} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <input
              type="text"
              dir="auto"
              value={hint}
              aria-label={tr(`Hint ${index + 1}`, `التلميح ${index + 1}`)}
              onChange={(e) => onChange(hints.map((h, i) => (i === index ? e.target.value : h)))}
              placeholder={tr('Think about what happens on the first pass', 'فكّر فيما يحدث في المرة الأولى')}
              className={fieldCls}
            />
            <RowTools
              index={index}
              total={hints.length}
              name={name}
              onMove={(by) => onChange(moved(hints, index, by))}
              onRemove={() => onChange(hints.filter((_, i) => i !== index))}
            />
          </div>
        );
      })}
      {hints.length < MAX_ITEMS && (
        <button type="button" onClick={() => onChange([...hints, ''])} className={btnSecond}>
          <Plus size={16} aria-hidden /> {tr('Add a hint', 'أضف تلميحًا')}
        </button>
      )}
    </div>
  );
};
