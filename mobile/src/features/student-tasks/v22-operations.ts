import { AuthError } from '../auth/contracts';
import { taskToInput } from '../tasks/model';
import type { TaskInput, TaskRecord } from '../tasks/model';
import type { Workspace } from './api';

type TaskIdentity = Pick<TaskRecord, 'id' | 'createdAt'>;
export type TaskOperation =
  | { kind: 'create'; draft: Readonly<TaskInput> }
  | { kind: 'edit'; task: TaskIdentity; draft: Readonly<TaskInput> }
  | { kind: 'complete' | 'reopen' | 'delete'; task: TaskIdentity };
type Entry = { operation: Readonly<TaskOperation>; state: 'sending' | 'uncertain' };
const empty: readonly Entry[] = [];

export function operationKey(operation: TaskOperation) {
  return operation.kind === 'create' ? 'new' : operation.task.id + '/' + operation.task.createdAt;
}

export function isTaskRefusal(error: unknown) {
  // These codes are returned before a personal task write can commit.
  return error instanceof AuthError && (
    (error.status === 400 && error.code === 'invalid_task')
    || (error.status === 409 && error.code === 'task_history_unavailable')
    || error.code === 'session_busy'
  );
}

export function matchesTask(task: TaskIdentity, candidate: TaskRecord) {
  return task.id === candidate.id && task.createdAt === candidate.createdAt;
}

export function confirmsTaskChange(operation: TaskOperation, result: Workspace, before: readonly TaskRecord[]) {
  if (operation.kind === 'create') return /^Task saved\./.test(result.notice ?? '')
    && result.tasks.some(candidate => !candidate.sharedSource && !before.some(task => matchesTask(task, candidate))
      && matchesDraft(operation.draft, candidate));
  const current = result.tasks.find(candidate => matchesTask(operation.task, candidate));
  switch (operation.kind) {
    case 'delete': return !current && result.notice === 'Task removed from your list. Its history is preserved.';
    case 'complete': return current?.status === 'completed';
    case 'reopen': return current?.status === 'pending';
    case 'edit': return !!current && /^Task saved\./.test(result.notice ?? '') && matchesDraft(operation.draft, current);
  }
}

function matchesDraft(draft: Readonly<TaskInput>, task: TaskRecord) {
  const confirmed = taskToInput(task);
  return confirmed.dueDate === draft.dueDate && confirmed.dueTime === draft.dueTime
    && task.title === draft.title.trim() && task.status === draft.status && task.priority === draft.priority
    && (task.subjectCode ?? '') === draft.subjectCode.trim() && (task.subjectName ?? '') === draft.subjectName.trim()
    && (task.description ?? '') === draft.description.trim();
}

export function completionMessage(task: TaskRecord, notice: string | null) {
  if (task.sharedSource?.kind === 'custom') return 'Task completed. This group task does not earn personal points.';
  if (!task.sharedSource && notice) {
    if (/^Completed\. \+\d+ points\.$/.test(notice)) return 'Task completed.' + notice.slice('Completed.'.length);
    if (notice === 'Completed. Daily task points limit reached; first completion recorded.'
      || notice === "Completed. This task's first-completion reward was already recorded.")
      return 'Task completed.' + notice.slice('Completed.'.length);
  }
  return 'Task completed. The reward amount is unavailable.';
}

// In memory only. Offline reconnection may restore the same owner's locks and drafts.
// Signing out or entering another account drops the previous owner's state.
export function createTaskOperations() {
  let owner: number | null = null, entries: readonly Entry[] = empty;
  const listeners = new Set<() => void>();
  const publish = (next: readonly Entry[]) => { entries = next; listeners.forEach(listener => listener()); };
  return {
    sync(stage: string, next: number | undefined) {
      if (stage === 'signedOut' || (stage === 'ready' && next !== owner)) {
        owner = stage === 'ready' ? next ?? null : null;
        publish(empty);
      }
    },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    snapshot(id: number) { return owner === id ? entries : empty; },
    serverSnapshot() { return empty; },
    begin(id: number, operation: TaskOperation) {
      if (owner !== id || entries.some(entry => entry.state === 'sending' || operationKey(entry.operation) === operationKey(operation)))
        return null;
      const frozen = Object.freeze({
        ...operation,
        ...('draft' in operation ? { draft: Object.freeze({ ...operation.draft }) } : {}),
        ...('task' in operation ? { task: Object.freeze({ id: operation.task.id, createdAt: operation.task.createdAt }) } : {}),
      });
      const entry: Entry = { operation: frozen, state: 'sending' };
      publish([...entries, entry]);
      return entry;
    },
    settle(id: number, entry: Entry, uncertain: boolean) {
      if (owner !== id || !entries.includes(entry)) return false;
      publish(uncertain ? entries.map(item => item === entry ? { ...entry, state: 'uncertain' } : item)
        : entries.filter(item => item !== entry));
      return true;
    },
  };
}

export const taskOperations = createTaskOperations();

