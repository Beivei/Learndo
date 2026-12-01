import type { TaskRecord } from './model';

// Resolve Home's navigation against the current repository read, not a stale copied record.
export function taskEntry(tasks: TaskRecord[], request: { taskId?: unknown; create?: unknown; review?: unknown }) {
  if (request.create === 'yes') return { kind: 'create' } as const;
  if (request.review === 'overdue') return { kind: 'review-overdue' } as const;
  if (typeof request.taskId !== 'string' || !request.taskId) return null;
  const task = tasks.find(item => item.id === request.taskId && !item.deletedAt);
  return task ? { kind: 'edit', task } as const : { kind: 'unavailable' } as const;
}
