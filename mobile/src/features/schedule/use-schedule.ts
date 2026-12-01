import { useCallback, useEffect, useRef, useState } from 'react';
import { demoScheduleRepository } from './demo-storage';
import type { ClassRecord } from './model';
import type { ScheduleRepository } from './repository';

export function useSchedule(repository: ScheduleRepository = demoScheduleRepository) {
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const working = useRef(false);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    if (working.current) return;
    working.current = true;
    setLoading(true);
    try {
      const saved = await repository.list();
      if (mounted.current) { setClasses(saved); setError(null); }
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : 'Your schedule could not be loaded.');
    } finally {
      working.current = false;
      if (mounted.current) setLoading(false);
    }
  }, [repository]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => { mounted.current = false; };
  }, [refresh]);

  async function change(action: (repo: ScheduleRepository) => Promise<ClassRecord[]>) {
    if (working.current || loading || error) return false;
    working.current = true;
    setBusy(true);
    try {
      const saved = await action(repository);
      if (mounted.current) setClasses(saved);
      return true;
    } finally {
      working.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return { classes, loading, busy, error, refresh, change };
}
