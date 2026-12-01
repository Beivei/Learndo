import { useCallback, useEffect, useRef, useState } from 'react';
import type { TaskRecord } from './model';
import type { TaskRepository } from './repository';
import { demoTaskRepository } from './demo-storage';

export function useTasks(repository: TaskRepository = demoTaskRepository) {
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const working = useRef(false);
  const mounted = useRef(true);
  const hydrated = useRef(false);

  const refresh = useCallback(async () => {
    if (working.current) return;
    working.current = true;
    // Keep the mounted list during warm reads so a focus refresh does not reset scroll.
    if (!hydrated.current) setLoading(true);
    setRefreshing(true);
    try {
      const saved = await repository.list();
      if (mounted.current) { hydrated.current = true; setTasks(saved); setError(null); }
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : 'Could not load your saved tasks.');
    } finally {
      working.current = false;
      if (mounted.current) { setLoading(false); setRefreshing(false); }
    }
  }, [repository]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => { mounted.current = false; };
  }, [refresh]);

  async function change(action: (repo: TaskRepository) => Promise<TaskRecord[]>) {
    if (working.current || loading || error) return false;
    working.current = true;
    setBusy(true);
    try {
      const saved = await action(repository);
      if (mounted.current) setTasks(saved);
      return true;
    } finally {
      working.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return { tasks, loading, refreshing, busy, error, refresh, change };
}
