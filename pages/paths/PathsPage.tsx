import React from 'react';
import PageHeader from '../../components/ui/PageHeader';
import PathsIcon from '../../components/ui/PathsIcon';
import PathCard from '../../components/paths/PathCard';
import PathsPreview from '../../components/paths/PathsPreview';
import { useLang } from '../../contexts/LangContext';
import { getPublishedCreatorPaths } from '../../services/creatorDataService';

const PathsPage: React.FC = () => {
  const { t, lang } = useLang();
  const publishedPaths = getPublishedCreatorPaths();
  const none = publishedPaths.length === 0;

  return (
    <div className="space-y-8">
      <PageHeader
        iconNode={<PathsIcon size={38} className="flex-shrink-0 text-[#60a5fa]" />}
        title={t('sidebar.paths')}
        subtitle={
          none
            ? lang === 'ar'
              ? 'يرتّب المسار الوحدات نحو وظيفة واحدة، وينتهي باختبار وشهادة.'
              : 'A path puts modules in order for one job, and ends with an exam and a certificate.'
            : t('features.paths.desc')
        }
      />

      {none ? (
        <PathsPreview />
      ) : (
        <div data-tour-id="paths-grid" className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {publishedPaths.map((p, i) => (
            <PathCard key={p.id} path={p} index={i} />
          ))}
        </div>
      )}
    </div>
  );
};

export default PathsPage;
