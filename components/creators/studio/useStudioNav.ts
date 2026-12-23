import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import { useSyncStatus } from '../../../hooks/useSyncStatus';
import { CONTENT_EVENT } from '../../../services/contentEvents';
import { getAllCreatorContent } from '../../../services/creatorDataService';
import { hasPerm } from '../../../services/permissions';
import type { AcademyUser } from '../../../types';
import { STUDIO_TYPES, TYPE_OF_KIND, type StudioType, type StudioTypeId } from './studioTypes';

/** May this person write this kind? Programming has two permissions, one for
 *  lessons and one for whole languages, and either opens its list. */
export const canWrite = (user: AcademyUser | null | undefined, type: StudioType): boolean =>
  hasPerm(user, type.permission) || (type.id === 'programming' && hasPerm(user, 'programming-languages'));

/** The kinds of content this person works on. */
export function useStudioTypes(): StudioType[] {
  const { user } = useAuth();
  return useMemo(() => STUDIO_TYPES.filter((type) => canWrite(user, type)), [user]);
}

const countOwn = (): Record<StudioTypeId, number> => {
  const counts: Record<StudioTypeId, number> = { networking: 0, programming: 0, module: 0, os: 0, path: 0 };
  for (const item of getAllCreatorContent()) {
    // Units and programming modules hold content; they are not pieces of it.
    if (item.kind === 'networking-unit' || item.kind === 'programming-module') continue;
    counts[TYPE_OF_KIND[item.kind]] += 1;
  }
  return counts;
};

/** How many of each kind are mine, kept up to date as they are written. */
export function useStudioCounts(): Record<StudioTypeId, number> {
  const [counts, setCounts] = useState(countOwn);
  const { revision, loading } = useSyncStatus();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const recount = () => {
      if (timer) clearTimeout(timer);
      // A draft saves itself every few seconds. Once it settles is soon enough.
      timer = setTimeout(() => setCounts(countOwn()), 300);
    };
    recount();
    window.addEventListener(CONTENT_EVENT, recount);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener(CONTENT_EVENT, recount);
    };
  }, [revision, loading]);
  return counts;
}
