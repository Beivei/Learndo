import type { TaskRepository } from '../tasks/repository';
import type { ScheduleRepository } from '../schedule/repository';
import type { Resource } from '../dashboard/reader';
import { taskStatistics } from './model';

export interface ProfileActivity {
  tasks: Resource<ReturnType<typeof taskStatistics>>;
  meetings: Resource<number>;
}
export const loadingActivity = (): ProfileActivity => ({ tasks: { status: 'loading' }, meetings: { status: 'loading' } });
export function createProfileReader(sources: { tasks: Pick<TaskRepository, 'list'>; schedule: Pick<ScheduleRepository, 'list'> }, publish: (value: ProfileActivity) => void, clock = () => new Date()) {
  let generation = 0;
  return {
    async refresh() {
      const ticket = ++generation;
      publish(loadingActivity());
      const [tasks, classes] = await Promise.allSettled([Promise.resolve().then(() => sources.tasks.list()), Promise.resolve().then(() => sources.schedule.list())]);
      if (ticket !== generation) return;
      publish({ tasks: tasks.status === 'fulfilled' ? { status: 'ready', data: taskStatistics(tasks.value, clock()) } : { status: 'error', message: 'Saved task counts could not be loaded. Please try again.' },
        meetings: classes.status === 'fulfilled' ? { status: 'ready', data: classes.value.length } : { status: 'error', message: 'Saved class meetings could not be loaded. Please try again.' } });
    },
    cancel() { ++generation; },
  };
}
