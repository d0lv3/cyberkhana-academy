import React, { useState } from 'react';
import { ChevronDown, Languages } from 'lucide-react';
import type { Gap, GapPart, TranslationReport } from '../../../services/moduleLocalize';
import { useTr } from '../module-editor/fields';

const PART_LABEL: Record<GapPart, [string, string]> = {
  title: ['title', 'العنوان'],
  description: ['description', 'الوصف'],
  name: ['chapter name', 'اسم الفصل'],
  subtitle: ['subtitle', 'العنوان الفرعي'],
  body: ['lesson text', 'نص الدرس'],
  quiz: ['quiz', 'الاختبار'],
  brief: ['brief', 'وصف المهمة'],
  details: ['objectives and labels', 'الأهداف والتسميات'],
};

/** What the second language still lacks, over the form while that language is
 *  being written: how far it has come, and a way straight to each gap. */
const TranslationGaps: React.FC<{ report: TranslationReport; onOpen: (gap: Gap) => void }> = ({ report, onOpen }) => {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  const { gaps, lessons, language } = report;
  if (gaps.length === 0) return null;
  const share = lessons.total ? Math.round((lessons.done / lessons.total) * 100) : 0;
  return (
    <section className="rounded-xl border border-[#263248] bg-[#121a2a]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-[48px] w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-2.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]"
      >
        <Languages size={16} aria-hidden className="flex-shrink-0 text-[#9aa5bf]" />
        <span className="min-w-0 flex-1 text-[13px] text-[#b4bcd0]">
          {language === 'ar'
            ? tr(`${lessons.done} of ${lessons.total} lessons are in Arabic`, `الدروس المكتوبة بالعربية: ${lessons.done} من ${lessons.total}`)
            : tr(`${lessons.done} of ${lessons.total} lessons are in English`, `الدروس المكتوبة بالإنجليزية: ${lessons.done} من ${lessons.total}`)}
        </span>
        <span aria-hidden className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-[#1f2a3e] sm:block">
          <span className="block h-full rounded-full bg-[#00a859]" style={{ width: `${share}%` }} />
        </span>
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#f3a43a]">
          {tr(`${gaps.length} left to translate`, `بانتظار الترجمة: ${gaps.length}`)}
          <ChevronDown size={15} aria-hidden className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>
      {open && (
        <ul className="custom-scrollbar max-h-72 overflow-y-auto border-t border-[#1f2a3e] p-1.5">
          {gaps.map((gap, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpen(gap);
                }}
                className="flex min-h-[44px] w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg px-3 py-1.5 text-start outline-none transition-colors hover:bg-[#182235] focus-visible:ring-2 focus-visible:ring-[#00a859]"
              >
                <span className="w-16 flex-shrink-0 text-[13px] text-[#8592ad]">
                  {gap.target.tab === 'details'
                    ? tr('Details', 'التفاصيل')
                    : gap.target.tab === 'lab'
                      ? tr('Lab', 'مختبر')
                      : gap.target.si === undefined
                        ? tr('Chapter', 'فصل')
                        : tr('Lesson', 'درس')}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-[#f3f6ff]">
                  <bdi>{gap.name || tr('Untitled', 'بلا عنوان')}</bdi>
                </span>
                <span className="text-[13px] text-[#9aa5bf]">
                  {gap.parts.map((part) => tr(PART_LABEL[part][0], PART_LABEL[part][1])).join(tr(', ', '، '))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default TranslationGaps;
