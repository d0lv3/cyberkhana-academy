import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../services/api';

/** Load one admin endpoint when the tab that needs it opens, and again when
 *  `refreshKey` changes. The last answer stays on screen while the next one
 *  comes in. */
export function useAdminFetch<T>(path: string, refreshKey = 0) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const ticket = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++ticket.current;
    setLoading(true);
    setError(null);
    try {
      const next = await api.get<T>(path);
      if (mine === ticket.current) setData(next);
    } catch (err) {
      if (mine === ticket.current) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload, refreshKey]);

  return { data, loading, error, reload, setData };
}
