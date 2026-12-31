import React from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLang } from '../../contexts/LangContext';
import type { FailReason } from '../../services/completionService';
import Button from '../ui/EnhancedButton';
import CompletionNotice from '../ui/CompletionNotice';

/* ─── The bar under every lesson ───
 *
 * Back one lesson, where this one falls in the course, and one button that is
 * always the next thing to do. The same bar in the same place on every island,
 * so moving through a course is learned once.
 *
 * What the button says follows from the lesson alone:
 *   · nothing to prove      "Complete and continue"
 *   · a quiz, challenge or lab still to pass, it leads there, and the lesson
 *     can be left for later beside it
 *   · finished, or finished and waiting to be recorded, "Next lesson"
 *   · the last lesson       "Finish", which opens the ending
 */

export type GateKind = 'quiz' | 'challenge' | 'lab';

const GATE: Record<GateKind, { en: string; ar: string }> = {
  quiz: { en: 'Take the quiz', ar: 'ابدأ الاختبار' },
  challenge: { en: 'Solve the challenge', ar: 'حل التحدي' },
  lab: { en: 'Finish the lab', ar: 'أكمل المختبر' },
};

interface LessonBarProps {
  /** Where the lesson falls in the whole course, from 0. */
  index: number;
  total: number;
  done: boolean;
  /** When a finish held by the server's pace clock goes again. */
  pendingAt?: number | null;
  /** Why the last finish did not go through. */
  failure?: FailReason | null;
  saving?: boolean;
  /** What has to be passed before the lesson counts, and how to get to it. */
  gate?: { kind: GateKind; go: () => void } | null;
  /** The ending is on screen: there is nothing further to press. */
  ending?: boolean;
  /** Lessons finished, said in place of the position on the ending. */
  doneCount: number;
  onPrevious: () => void;
  /** To the next lesson, or past the last one to the ending. */
  onNext: () => void;
  /** Record the lesson and move on. */
  onComplete: () => void;
}

const LessonBar: React.FC<LessonBarProps> = ({
  index,
  total,
  done,
  pendingAt,
  failure,
  saving = false,
  gate,
  ending = false,
  doneCount,
  onPrevious,
  onNext,
  onComplete,
}) => {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const last = index >= total - 1;
  const settled = done || !!pendingAt;
  const previous = ar ? 'السابق' : 'Previous';

  let main: React.ReactNode = null;
  if (!ending) {
    if (settled) {
      main = (
        <Button onClick={onNext} rightIcon={last ? undefined : <ChevronRight size={16} className="rtl-flip" />}>
          {last ? (ar ? 'إنهاء' : 'Finish') : ar ? 'الدرس التالي' : 'Next lesson'}
        </Button>
      );
    } else if (gate) {
      main = (
        <>
          <Button variant="ghost" onClick={onNext} className="max-sm:!px-2">
            {ar ? 'لاحقًا' : 'Later'}
          </Button>
          <Button variant="secondary" onClick={gate.go}>
            {GATE[gate.kind][lang]}
          </Button>
        </>
      );
    } else {
      main = (
        <Button onClick={onComplete} isLoading={saving}>
          {last ? (ar ? 'إكمال' : 'Complete') : ar ? 'إكمال ومتابعة' : 'Complete and continue'}
        </Button>
      );
    }
  }

  return (
    <footer className="z-20 flex-shrink-0 border-t border-[#263248] bg-[#0e1626]">
      {!ending && !done && (pendingAt || failure) && (
        <div className="px-3 pt-3 md:px-6">
          <CompletionNotice readyAt={pendingAt} failure={failure} className="mx-auto max-w-3xl" />
        </div>
      )}
      <div className="lesson-actions flex items-center gap-2 px-3 py-3 sm:grid sm:grid-cols-[1fr_auto_1fr] md:px-6">
        {/* Pulled out by its own padding, so the arrow lines up with the one above. */}
        <div className="-ms-2 flex sm:-ms-4">
          <Button
            variant="ghost"
            onClick={onPrevious}
            disabled={index === 0 && !ending}
            aria-label={previous}
            leftIcon={<ChevronLeft size={16} className="rtl-flip" />}
            className={`max-sm:!px-2 ${index === 0 && !ending ? 'invisible' : ''}`}
          >
            <span className="max-sm:hidden">{previous}</span>
          </Button>
        </div>

        <p className="flex items-center gap-1.5 whitespace-nowrap text-sm text-[#9aa5bf]">
          {done && !ending && (
            <CheckCircle2 size={15} className="text-[#00a859]" aria-label={ar ? 'مكتمل' : 'Completed'} />
          )}
          <span className="max-sm:hidden">
            {ending
              ? ar ? `أكملت ${doneCount} من ${total}` : `${doneCount} of ${total} done`
              : ar ? `الدرس ${index + 1} من ${total}` : `Lesson ${index + 1} of ${total}`}
          </span>
          <span dir="ltr" className="tabular-nums sm:hidden">
            {ending ? doneCount : index + 1}/{total}
          </span>
        </p>

        <div className="flex items-center justify-end gap-1.5 max-sm:ms-auto sm:gap-2">{main}</div>
      </div>
    </footer>
  );
};

export default LessonBar;
