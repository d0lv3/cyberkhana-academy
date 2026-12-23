import React from 'react';
import { STATUS_META, type ContentStatus } from '../../services/creatorTypes';
import { useLang } from '../../contexts/LangContext';

/** How a stage looks wherever it is named: text, border and ground. Each text
 *  colour reads at 4.5:1 or better on its own ground. */
export const STATUS_LOOK: Record<ContentStatus, { text: string; border: string; ground: string }> = {
  draft: { text: '#aab4ca', border: '#3a475f', ground: '#1a2332' },
  in_review: { text: '#f3a43a', border: '#5b4526', ground: '#221f1f' },
  published: { text: '#74dfac', border: '#1c5a40', ground: '#10271f' },
};

const StatusBadge: React.FC<{ status: ContentStatus; className?: string }> = ({ status, className = '' }) => {
  const { lang } = useLang();
  const meta = STATUS_META[status];
  const look = STATUS_LOOK[status];
  return (
    <span
      className={`inline-flex min-h-[24px] items-center whitespace-nowrap rounded-full border px-2.5 text-xs font-semibold ${className}`}
      style={{ color: look.text, backgroundColor: look.ground, borderColor: look.border }}
    >
      {lang === 'ar' ? meta.labelAr : meta.label}
    </span>
  );
};

export default StatusBadge;
