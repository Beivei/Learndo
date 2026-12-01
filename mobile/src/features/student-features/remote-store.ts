import { ScheduleConflictError } from '../schedule/conflict';
export interface RemoteState<T> { data: T | null; busy: boolean; error: string | null; notice: string | null }
// Memory only. This controller never reads/writes prototype storage or caches another account.
export function createRemoteStore<T, A extends { list(): Promise<T> }>(api: A) {
  let state: RemoteState<T> = { data: null, busy: false, error: null, notice: null }, active = true, revision = 0;
  const listeners = new Set<(state: RemoteState<T>) => void>();
  function publish(next: RemoteState<T>) { state = next; if (active) listeners.forEach(fn => fn(next)); }
  return {
    getState: () => state,
    subscribe(fn: (state: RemoteState<T>) => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    activate() { active = true; },
    dispose() { active = false; revision++; state = { data: null, busy: false, error: null, notice: null }; },
    async refresh() {
      if (!active || state.busy) return;
      const ticket = ++revision; publish({ ...state, busy: true, notice: null });
      try { const data = await api.list(); if (active && ticket === revision) { publish({ data, busy: false, error: null, notice: null }); return data; } }
      catch (e) { if (active && ticket === revision) publish({ data: null, busy: false, error: e instanceof Error ? e.message : 'Reconnect and retry.', notice: null }); }
    },
    async change(action: (api: A) => Promise<T>) {
      if (!active || state.busy || !state.data || state.error) return false;
      const ticket = ++revision; publish({ ...state, busy: true, notice: null });
      try { const data = await action(api); if (!active || ticket !== revision) return false; publish({ data, busy: false, error: null, notice: 'Saved to your account.' }); return true; }
      catch (e) {
        if (active && ticket === revision) {
          // An overlap refuses without writes and keeps the form open for explicit review.
          // Other uncertain writes force a fresh read before another mutation is allowed.
          if (e instanceof ScheduleConflictError) publish({ ...state, busy: false, notice: null });
          else publish({ data: null, busy: false, error: e instanceof Error ? e.message : 'Refresh before trying again.', notice: null });
        }
        throw e;
      }
    },
  };
}
