import { AuthError } from '../auth/contracts';
import type { GroupTask } from './custom-api';

export function groupDeadlineLabel({ dueAt, dueTimeIsDefault }: Pick<GroupTask, 'dueAt' | 'dueTimeIsDefault'>, timeZone?: string) {
  if (dueAt === null) return 'No due date';
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone, month: '2-digit', day: '2-digit', year: 'numeric',
    ...(dueTimeIsDefault ? {} : { hour: 'numeric', minute: '2-digit', hour12: true }),
  });
  const { month, day, year, hour, minute, dayPeriod } = Object.fromEntries(
    formatter.formatToParts(new Date(dueAt)).map(({ type, value }) => [type, value]),
  );
  const date = `Due on ${month}/${day}/${year}`;
  return dueTimeIsDefault ? date : `${date} at ${hour}:${minute} ${dayPeriod}`;
}

export interface PendingGroupChange { id: string; key: string }
export function readPending(raw: string | null): PendingGroupChange[] {
  if (raw === null) return [];
  const value = JSON.parse(raw);
  if (!Array.isArray(value) || value.some(p => !p || typeof p.key !== 'string' ||
    !/^(gcreate|join|(?:gleave|gdel|gedit|tcreate):[1-9]\d*|(?:mrm|tdone|tedit|tdel|att):[1-9]\d*:[1-9]\d*)$/.test(p.key) ||
    typeof p.id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(p.id))) throw Error('Invalid saved group operations.');
  return value;
}

export function operationConflicts(first: string, second: string) {
  if (first === second) return true;
  const [a = '', group, item] = first.split(':'), [b = '', otherGroup, otherItem] = second.split(':');
  if (group === undefined || group !== otherGroup) return false;
  if (['gdel', 'gleave'].includes(a) || ['gdel', 'gleave'].includes(b)) return true;
  if (a === 'mrm' && (b.startsWith('t') || b === 'att') || b === 'mrm' && (a.startsWith('t') || a === 'att')) return true;
  if (a === 'att' || b === 'att') return item === otherItem && (a === 'tdel' || b === 'tdel');
  return a.startsWith('t') && b.startsWith('t') && item === otherItem;
}

export function uncertainGroupChange(error: unknown) {
  return !(error instanceof AuthError) || error.status === 0 || error.status >= 500 ||
    ['group_operation_known', 'group_unavailable', 'invalid_response', 'network'].includes(error.code);
}

export function groupTasks(tasks: GroupTask[], user: number) {
  const waiting = tasks.filter(t => t.assignees.some(a => a.userId === user && !a.completedAt));
  const completed = tasks.filter(t => t.isComplete);
  return [{ label: 'Waiting on you', tasks: waiting },
    { label: 'In progress', tasks: tasks.filter(t => !waiting.includes(t) && !completed.includes(t)) },
    { label: 'Completed', tasks: completed }].filter(section => section.tasks.length);
}

export function canRemoveMember(ownerId: number, actorId: number, memberId: number, currentlyActive: boolean) {
  return actorId === ownerId && memberId !== ownerId && currentlyActive;
}

