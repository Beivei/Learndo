import { DEMO_TIME_ZONE, calendarTimestamp, dateKey, deadlineUtc, timeKey } from '../../lib/calendar-time';
export { DEMO_TIME_ZONE, dateKey, deadlineUtc, timeKey } from '../../lib/calendar-time';
export type TaskStatus = 'pending' | 'inProgress' | 'completed';
export type TaskPriority = 'normal' | 'high';
export type TaskFilter = 'all' | 'pending' | 'completed';

// Shared presentation shape. Local demo repositories are separate from the
// authenticated API and its linked, server-owned group assignments.
export type TaskRecord = {
  id: string;
  title: string;
  description: string | null;
  subjectCode: string | null;
  subjectName: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  timeZone: string;
  dueAt: string | null;
  dueTimeIsDefault: boolean;
  originalDueAt: string | null;
  originalDueWeekStart: string | null;
  completedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  sharedSource?: { kind: 'custom' | 'section'; groupId: number; groupName: string; assignmentId: number } | null;
};

export type TaskInput = {
  title: string;
  description: string;
  subjectCode: string;
  subjectName: string;
  dueDate: string;
  dueTime: string | null;
  priority: TaskPriority;
  status: TaskStatus;
};

export type TaskErrors = Partial<Record<keyof TaskInput, string>>;
export const taskLimits = { title: 150, description: 1000, subjectCode: 20, subjectName: 150 } as const;

function dayNumber(key: string) {
  return (calendarTimestamp(key) ?? 0) / 86400000;
}

export function mondayFor(date: string) {
  const value = new Date(calendarTimestamp(date) ?? 0);
  value.setUTCDate(value.getUTCDate() - (value.getUTCDay() + 6) % 7);
  return value.toISOString().slice(0, 10);
}

export function emptyTaskInput(): TaskInput {
  return { title: '', description: '', subjectCode: '', subjectName: '', dueDate: '', dueTime: null, priority: 'normal', status: 'pending' };
}

export type EditableTask = Pick<TaskRecord, 'title' | 'description' | 'subjectCode' | 'subjectName' |
  'dueAt' | 'dueTimeIsDefault' | 'timeZone' | 'priority' | 'status'>;

export function taskToInput(task: EditableTask): TaskInput {
  return {
    title: task.title, description: task.description ?? '', subjectCode: task.subjectCode ?? '', subjectName: task.subjectName ?? '',
    dueDate: task.dueAt === null ? '' : dateKey(new Date(task.dueAt), task.timeZone),
    dueTime: task.dueAt === null || task.dueTimeIsDefault ? null : timeKey(new Date(task.dueAt), task.timeZone),
    priority: task.priority, status: task.status,
  };
}

export function validateTaskInput(input: TaskInput, optionalDeadline = false) {
  const errors: TaskErrors = {};
  if (!input.title.trim()) errors.title = 'Please enter a task title.';
  for (const field of ['title', 'description', 'subjectCode', 'subjectName'] as const) {
    if ([...input[field].trim()].length > taskLimits[field]) errors[field] = `Please use ${taskLimits[field]} characters or fewer.`;
  }
  if (!input.dueDate && (!optionalDeadline || input.dueTime !== null)) errors.dueDate = 'Please choose a due date.';
  else if (input.dueDate && calendarTimestamp(input.dueDate) === null) errors.dueDate = 'Please choose a valid date.';
  if (input.dueTime !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.dueTime)) errors.dueTime = 'Please choose a valid time.';
  if (!['normal', 'high'].includes(input.priority)) errors.priority = 'Please choose Normal or High.';
  if (!['pending', 'inProgress', 'completed'].includes(input.status)) errors.status = 'Please choose a task status.';
  return errors;
}

export function saveTaskInput(input: TaskInput, now: Date, id: string, previous?: TaskRecord): TaskRecord {
  const errors = validateTaskInput(input);
  if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
  const zone = previous?.timeZone ?? DEMO_TIME_ZONE;
  const dueAt = deadlineUtc(input.dueDate, input.dueTime, zone);
  if (!dueAt) throw new Error('That local date and time is not available. Please choose again.');
  const timestamp = now.toISOString();
  return {
    id, title: input.title.trim(), description: input.description.trim() || null,
    subjectCode: input.subjectCode.trim() || null, subjectName: input.subjectName.trim() || null,
    priority: input.priority, status: input.status, timeZone: zone,
    dueAt, dueTimeIsDefault: input.dueTime === null,
    originalDueAt: previous?.originalDueAt ?? dueAt,
    originalDueWeekStart: previous?.originalDueWeekStart ?? mondayFor(input.dueDate),
    completedAt: input.status === 'completed' ? previous?.completedAt ?? timestamp : null,
    deletedAt: previous?.deletedAt ?? null, createdAt: previous?.createdAt ?? timestamp, updatedAt: timestamp,
  };
}

export function urgency(task: TaskRecord, now = new Date()) {
  if (task.status === 'completed' || task.dueAt === null) return 'neutral' as const;
  const difference = dayNumber(dateKey(new Date(task.dueAt), task.timeZone)) - dayNumber(dateKey(now, task.timeZone));
  return difference <= 0 ? 'red' as const : difference === 1 ? 'yellow' as const : 'green' as const;
}

export function dueLabel(task: TaskRecord, now = new Date()) {
  if (task.dueAt === null) return 'No due date';
  const due = new Date(task.dueAt);
  const difference = dayNumber(dateKey(due, task.timeZone)) - dayNumber(dateKey(now, task.timeZone));
  const day = difference === 0 ? 'Today' : difference === 1 ? 'Tomorrow' : new Intl.DateTimeFormat('en-US', {
    timeZone: task.timeZone, month: 'short', day: 'numeric', year: 'numeric',
  }).format(due);
  const time = new Intl.DateTimeFormat('en-US', { timeZone: task.timeZone, hour: 'numeric', minute: '2-digit' }).format(due);
  return `${day}, ${time}${task.dueTimeIsDefault ? ' (Default)' : ''}`;
}

export function subjectKey(task: Pick<TaskRecord, 'subjectCode' | 'subjectName'>) {
  return JSON.stringify([task.subjectCode, task.subjectName]);
}

export function subjectLabel(task: Pick<TaskRecord, 'subjectCode' | 'subjectName'>) {
  return [task.subjectCode, task.subjectName].filter(Boolean).join(' · ') || 'No subject';
}

// Presentation order only: never rewrite records or let priority outrank an earlier deadline.
export function compareDeadline(a: TaskRecord, b: TaskRecord) {
  if (a.dueAt === null) return b.dueAt === null ? 0 : 1;
  if (b.dueAt === null) return -1;
  return Date.parse(a.dueAt) - Date.parse(b.dueAt);
}

export function compareTasksByDeadline(a: TaskRecord, b: TaskRecord) {
  return compareDeadline(a, b)
    || Number(b.priority === 'high') - Number(a.priority === 'high')
    || Date.parse(a.createdAt) - Date.parse(b.createdAt)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function visibleTasks(tasks: TaskRecord[], filter: TaskFilter, subject: string | null) {
  return tasks.filter(t => !t.deletedAt && (subject === null || subjectKey(t) === subject)
    && (filter === 'all' || (filter === 'completed' ? t.status === 'completed' : t.status !== 'completed')))
    .sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed') || compareTasksByDeadline(a, b));
}

export function needsLateWeekDeleteWarning(task: TaskRecord, now: Date) {
  const today = dateKey(now, task.timeZone);
  const weekday = new Date(calendarTimestamp(today) ?? 0).getUTCDay();
  return task.status !== 'completed' && mondayFor(today) === task.originalDueWeekStart && [5, 6, 0].includes(weekday);
}
