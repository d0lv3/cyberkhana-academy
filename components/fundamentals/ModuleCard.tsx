import React from 'react';
import { useNavigate } from 'react-router-dom';
import ImageCard from '../ui/ImageCard';
import { Clock, Layers, FileText, Video } from 'lucide-react';
import DifficultyBadge from '../ui/DifficultyBadge';
import { AuthorCredits } from '../ui/AuthorChip';
import { useLang } from '../../contexts/LangContext';
import { MODULE_DOMAIN_META, moduleDomain, coverImageSrc, modulePath, type FundamentalModule } from '../../data/fundamentalsData';
import { creditsOf } from '../../services/creatorTypes';
import { moduleText } from '../../services/contentLang';
import { moduleProgress } from '../../services/courseNav';
import { useProgressTick } from '../../hooks/useCourseProgress';
import ModuleLanguageBadge from './ModuleLanguageBadge';
import CardProgress, { DoneMark } from './CardProgress';

const contentTypeIcons = {
  video: Video,
  text: FileText,
  mixed: Layers,
} as const;

const contentTypeLabels = {
  video: { en: 'Video', ar: 'فيديو' },
  text: { en: 'Text', ar: 'نصي' },
  mixed: { en: 'Mixed', ar: 'مختلط' },
} as const;

interface ModuleCardProps {
  module: FundamentalModule;
  index?: number;
}

/**
 * Canonical fundamental-module tile — a square cover-image card shared by every
 * Fundamentals pillar page and the Modules hub. Creators upload the cover image;
 * when absent it falls back to an accent-tinted gradient.
 */
const ModuleCard: React.FC<ModuleCardProps> = ({ module: mod }) => {
  const { lang, t } = useLang();
  const navigate = useNavigate();
  const ContentIcon = contentTypeIcons[mod.contentType];
  const domain = MODULE_DOMAIN_META[moduleDomain(mod)];

  useProgressTick();
  const { count, total } = moduleProgress(mod);

  const open = () => navigate(modulePath(mod));

  return (
    <ImageCard
      src={coverImageSrc(mod.coverImage)}
      alt={moduleText(mod, mod.title, lang)}
      imageClassName="transition-transform duration-500 group-hover:scale-[1.04]"
      fallback={
        <div className="absolute inset-0" style={{ background: `linear-gradient(150deg, ${mod.iconColor}33 0%, #0d1117 62%)` }}>
          <Layers size={96} className="absolute -bottom-3 end-3 opacity-[0.08]" style={{ color: mod.iconColor }} />
        </div>
      }
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      }}
      className="group relative aspect-square w-full cursor-pointer overflow-hidden rounded-2xl border border-[#263248] bg-[#121a2a] transition-all duration-200 hover:-translate-y-1 hover:border-[#00a859]/50 hover:shadow-lg hover:shadow-black/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a859]/50"
    >
      {/* Readability scrims — darken top (badges) and bottom (title) over any image */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#080c14] via-[#080c14]/55 to-transparent" />
      <div className="absolute inset-x-0 top-0 h-1/3 bg-gradient-to-b from-[#080c14]/70 to-transparent" />

      {/* Top: category (domain) tag + content-type badge, or the tick once it is finished */}
      <div className="absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-1.5 p-2.5 sm:p-3 min-w-0">
        <span
          className={`inline-flex max-w-full items-center truncate rounded-md border px-2 py-0.5 text-[11px] sm:text-xs font-semibold backdrop-blur-sm ${domain.badgeCls}`}
        >
          {domain.label[lang]}
        </span>
        {count > 0 && count >= total ? (
          <DoneMark />
        ) : (
          <span className="inline-flex max-w-full items-center gap-1 truncate rounded-md border border-white/10 bg-black/45 px-2 py-0.5 text-[11px] sm:text-xs font-semibold text-[#e5e9f0] backdrop-blur-sm">
            <ContentIcon size={12} />
            {contentTypeLabels[mod.contentType][lang]}
          </span>
        )}
      </div>

      {/* Bottom: title + difficulty + compact stats */}
      <div className="absolute inset-x-0 bottom-0 p-4">
        <h3 className="mb-2 line-clamp-2 text-base font-bold leading-snug text-[#f3f6ff] transition-colors group-hover:text-[#00a859]">
          {/* Its own direction: an Arabic title on an English page still reads right to left. */}
          <span dir="auto">{moduleText(mod, mod.title, lang)}</span>
        </h3>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#aab3c7]" dir="ltr">
          <DifficultyBadge difficulty={mod.difficulty} className="backdrop-blur-sm" />
          <span className="inline-flex items-center gap-1">
            <Clock size={11} /> {mod.estimatedHours}{t('card.hoursShort')}
          </span>
          <span className="inline-flex items-center gap-1">
            <Layers size={11} /> {mod.totalModules} {t(mod.totalModules === 1 ? 'card.section' : 'card.sections')}
          </span>
          <ModuleLanguageBadge module={mod} compact />
        </div>
        <AuthorCredits
          credits={creditsOf(mod)}
          lang={lang}
          className="mt-2 max-w-full text-[11px] font-medium text-[#aab3c7]"
        />
        <CardProgress count={count} total={total} />
      </div>
    </ImageCard>
  );
};

export default ModuleCard;
