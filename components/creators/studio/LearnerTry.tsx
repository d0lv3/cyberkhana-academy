import React, { useRef } from 'react';
import { Trophy, X } from 'lucide-react';
import { CodingEnvironment } from '../../code-editor';
import type { RunnerLanguage } from '../../code-editor/runners';
import LessonVideo from '../../ui/LessonVideo';
import MarkdownPreview from '../MarkdownPreview';
import { useTr } from '../module-editor/fields';
import type { TestCase } from '../../../data/programming/types';
import { btnSecond, useWindow } from './ui';

/** A concept as a learner has it, over the whole window: the text on one side,
 *  and beside it the same place to write and run code, tests and hints and all.
 *  Nothing done here is recorded. */
const LearnerTry: React.FC<{
  title: string;
  dir: 'ltr' | 'rtl';
  body: string;
  videoId: string;
  language: RunnerLanguage;
  starterCode: string;
  challenge?: { testCases: TestCase[]; hints: string[]; solution: string };
  onClose: () => void;
}> = ({ title, dir, body, videoId, language, starterCode, challenge, onClose }) => {
  const tr = useTr();
  const page = useRef<HTMLDivElement>(null);
  useWindow(true, page, onClose);

  return (
    <div
      ref={page}
      role="dialog"
      aria-modal="true"
      aria-label={tr('As a learner has it', 'كما يراه المتعلم')}
      tabIndex={-1}
      className="fixed inset-0 z-[60] flex flex-col bg-[#0d1117] outline-none"
    >
      <header className="flex min-h-[64px] items-center justify-between gap-3 border-b border-[#263248] bg-[#0b1019] px-4 sm:px-6">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold text-[#f3f6ff]">
            <bdi>{title}</bdi>
          </p>
          <p className="truncate text-[13px] text-[#9aa5bf]">
            {tr('As a learner has it. Nothing you do here is recorded.', 'كما يراه المتعلم. لا يُسجَّل شيء مما تفعله هنا.')}
          </p>
        </div>
        <button type="button" onClick={onClose} className={btnSecond}>
          <X size={16} aria-hidden /> {tr('Close', 'إغلاق')}
        </button>
      </header>
      <div className="custom-scrollbar grid min-h-0 flex-1 gap-5 overflow-y-auto p-4 sm:p-6 lg:grid-cols-2 lg:overflow-hidden">
        <div dir={dir} className="custom-scrollbar min-w-0 rounded-2xl border border-[#263248] bg-[#0b1019] p-6 lg:overflow-y-auto">
          {challenge && (
            <p className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#f3a43a]">
              <Trophy size={15} aria-hidden /> {dir === 'rtl' ? 'تحدٍّ' : 'Challenge'}
            </p>
          )}
          <h2 className="mb-4 break-words text-[22px] font-bold leading-snug text-[#f3f6ff]">{title}</h2>
          {videoId && <LessonVideo videoId={videoId} title={title} className="mb-6" />}
          <MarkdownPreview content={body} />
        </div>
        <div className="h-[640px] min-w-0 lg:h-auto lg:min-h-0 lg:overflow-y-auto">
          <CodingEnvironment
            starterCode={starterCode}
            language={language}
            testCases={challenge?.testCases.length ? challenge.testCases : undefined}
            hints={challenge?.hints.length ? challenge.hints : undefined}
            solution={challenge?.solution.trim() ? challenge.solution : undefined}
          />
        </div>
      </div>
    </div>
  );
};

export default LearnerTry;
