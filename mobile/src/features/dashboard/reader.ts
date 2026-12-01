import type { TaskRepository } from '../tasks/repository';
import type { TaskRecord } from '../tasks/model';
import type { ScheduleRepository } from '../schedule/repository';
import type { ClassRecord } from '../schedule/model';

export type Resource<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string };
export type DashboardState = { tasks: Resource<TaskRecord[]>; classes: Resource<ClassRecord[]>; now: Date };
export type DashboardSources = { tasks: Pick<TaskRepository, 'list'>; schedule: Pick<ScheduleRepository, 'list'> };

export function loadingDashboard(now: Date): DashboardState {
  return { tasks: { status: 'loading' }, classes: { status: 'loading' }, now };
}

// A temporary read-only view. No Dashboard records, storage keys or write methods.
export function createDashboardReader(sources: DashboardSources, publish: (state: DashboardState) => void, clock = () => new Date()) {
  let generation = 0;
  let snapshot = loadingDashboard(clock());
  function emit(state: DashboardState) { snapshot = state; publish(state); }
  return {
    async refresh() {
      const request = ++generation;
      // Refresh time immediately, retaining ready content until the new reads settle.
      // A real read failure still becomes an error, never a pretend empty result.
      emit({ tasks: snapshot.tasks.status === 'ready' ? snapshot.tasks : { status: 'loading' },
        classes: snapshot.classes.status === 'ready' ? snapshot.classes : { status: 'loading' }, now: clock() });
      const [tasks, classes] = await Promise.allSettled([
        Promise.resolve().then(() => sources.tasks.list()),
        Promise.resolve().then(() => sources.schedule.list()),
      ]);
      if (request !== generation) return;
      emit({
        tasks: tasks.status === 'fulfilled' ? { status: 'ready', data: tasks.value } : { status: 'error', message: 'Your saved tasks could not be loaded. Open Tasks or try again.' },
        classes: classes.status === 'fulfilled' ? { status: 'ready', data: classes.value } : { status: 'error', message: 'Your saved classes could not be loaded. Open Schedule or try again.' },
        now: clock(),
      });
    },
    cancel() { generation++; },
  };
}
