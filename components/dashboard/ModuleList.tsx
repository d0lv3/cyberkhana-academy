import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useLang } from '../../contexts/LangContext';
import { modulePath, type FundamentalModule } from '../../data/fundamentalsData';
import { lessonCount, lessonsDone } from './counts';
import { Panel, TextButton } from './Panel';

/* ─── Modules: the other ones already started, or a few to begin ─── */
const ModuleList: React.FC<{ started: boolean; items: { mod: FundamentalModule; done: number }[] }> = ({ started, items }) => {
  const { lang } = useLang();
  const navigate = useNavigate();
  const ar = lang === 'ar';
  return (
    <Panel
      title={started ? (ar ? 'وحدات قيد التقدم' : 'Modules in progress') : ar ? 'ابدأ وحدة' : 'Start a module'}
      action={<TextButton onClick={() => navigate('/modules')}>{ar ? 'عرض الكل' : 'View all'}</TextButton>}
    >
      <ul className="-mt-2 divide-y divide-[#1b2539]">
        {items.map(({ mod, done }) => (
          <li key={mod.id}>
            <button
              onClick={() => navigate(modulePath(mod))}
              className="group flex w-full items-baseline justify-between gap-4 rounded-md py-3 text-start text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50"
            >
              <span className="line-clamp-2 min-w-0 font-medium text-[#d2d7e3] transition-colors group-hover:text-[#f3f6ff]">
                <bdi>{mod.title[lang] || mod.title.en || mod.title.ar}</bdi>
              </span>
              <span className="flex-shrink-0 text-[#8592ad]">
                {done > 0 ? lessonsDone(lang, done, mod.totalLessons) : lessonCount(lang, mod.totalLessons)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
};

export default ModuleList;
