import { saveTaskInput } from './model';
import type { TaskInput, TaskRecord } from './model';
import { createSerialQueue } from '../../data/local-storage';
import type { LocalStorage } from '../../data/local-storage';

export interface TaskRepository {
  list(): Promise<TaskRecord[]>;
  create(input: TaskInput): Promise<TaskRecord[]>;
  update(id: string, input: TaskInput): Promise<TaskRecord[]>;
  setCompleted(id: string, completed: boolean): Promise<TaskRecord[]>;
  remove(id: string): Promise<TaskRecord[]>;
}

export interface TaskStorage extends LocalStorage {}

export const DEMO_TASKS_KEY = '@learndo/demo-tasks:v1';
const readError = 'Your saved demo tasks could not be read. They have been kept unchanged. Please try again.';

function isTimestamp(value: unknown) {
  return typeof value === 'string' && value.endsWith('Z') && Number.isFinite(Date.parse(value));
}

function isTask(value: unknown): value is TaskRecord {
  if (!value || typeof value !== 'object') return false;
  const t = value as Record<string, unknown>;
  return typeof t.id === 'string' && !!t.id && typeof t.title === 'string' && !!t.title.trim()
    && ['description', 'subjectCode', 'subjectName'].every(k => t[k] === null || typeof t[k] === 'string')
    && ['normal', 'high'].includes(String(t.priority)) && ['pending', 'inProgress', 'completed'].includes(String(t.status))
    && t.timeZone === 'Asia/Manila' && isTimestamp(t.dueAt) && typeof t.dueTimeIsDefault === 'boolean'
    && isTimestamp(t.originalDueAt) && typeof t.originalDueWeekStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.originalDueWeekStart)
    && (t.status === 'completed' ? isTimestamp(t.completedAt) : t.completedAt === null)
    && (t.deletedAt === null || isTimestamp(t.deletedAt)) && isTimestamp(t.createdAt) && isTimestamp(t.updatedAt);
}

export function createDemoTaskRepository(storage: TaskStorage, clock = () => new Date()): TaskRepository {
  const serial = createSerialQueue();

  async function read(): Promise<TaskRecord[]> {
    const raw = await storage.getItem(DEMO_TASKS_KEY);
    if (raw === null) return [];
    try {
      const saved = JSON.parse(raw);
      if (saved.version !== 1 || !Array.isArray(saved.tasks) || !saved.tasks.every(isTask)
        || new Set(saved.tasks.map((t: TaskRecord) => t.id)).size !== saved.tasks.length) throw new Error(readError);
      return saved.tasks;
    } catch {
      // Never replace unreadable or newer-version data with an empty list.
      throw new Error(readError);
    }
  }

  function mutate(change: (tasks: TaskRecord[]) => TaskRecord[]) {
    return serial(async () => {
      const tasks = change(await read());
      await storage.setItem(DEMO_TASKS_KEY, JSON.stringify({ version: 1, tasks }));
      // Publish only after persistence succeeds. Writes cannot overtake each other.
      return tasks.filter(t => !t.deletedAt);
    });
  }

  function changeOne(id: string, change: (task: TaskRecord) => TaskRecord) {
    return mutate(tasks => {
      const found = tasks.find(t => t.id === id && !t.deletedAt);
      if (!found) throw new Error('This task is no longer available. Please refresh the list.');
      return tasks.map(t => t.id === id ? change(t) : t);
    });
  }

  return {
    list: () => serial(async () => (await read()).filter(t => !t.deletedAt)),
    create: input => mutate(tasks => {
      let id: string;
      do { id = `demo-${clock().getTime().toString(36)}-${Math.random().toString(36).slice(2, 12)}`; }
      while (tasks.some(t => t.id === id));
      return [...tasks, saveTaskInput(input, clock(), id)];
    }),
    update: (id, input) => changeOne(id, t => saveTaskInput(input, clock(), id, t)),
    setCompleted: (id, completed) => changeOne(id, t => ({
      ...t, status: completed ? 'completed' : 'pending',
      completedAt: completed ? t.completedAt ?? clock().toISOString() : null, updatedAt: clock().toISOString(),
    })),
    remove: id => changeOne(id, t => ({ ...t, deletedAt: clock().toISOString(), updatedAt: clock().toISOString() })),
  };
}
