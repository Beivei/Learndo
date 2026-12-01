import { dateKey } from '../../lib/calendar-time';
import { urgency } from './model';
import type { TaskRecord } from './model';

// Shared UI clock boundary; deadline storage/calculation remains in the existing model.
export function millisecondsUntilNextMinute(now: Date) {
  const elapsed = now.getTime() % 60000;
  return elapsed === 0 ? 1 : 60001 - elapsed;
}

export function isTaskOverdue(task: TaskRecord, now: Date) {
  return task.dueAt !== null && !task.deletedAt && task.status !== 'completed' && Date.parse(task.dueAt) < now.getTime();
}

export function taskStatusLabel(task: TaskRecord, now: Date) {
  const tone = urgency(task, now);
  const label = task.status === 'completed' ? 'Completed' : task.dueAt === null ? 'No due date' : isTaskOverdue(task, now) ? 'Overdue'
    : dateKey(new Date(task.dueAt), task.timeZone) === dateKey(now, task.timeZone) ? 'Due today'
      : tone === 'yellow' ? 'Due tomorrow' : 'Due later';
  return { tone, label };
}
