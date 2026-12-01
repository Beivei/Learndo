import { createSerialQueue } from '../../data/local-storage';
import type { LocalStorage } from '../../data/local-storage';
import { conflictsFor, saveClassInput, validateClassInput } from './model';
import type { ClassInput, ClassRecord } from './model';

export const DEMO_CLASSES_KEY = '@learndo/demo-classes:v1';
import { ScheduleConflictError } from './conflict';
export { ScheduleConflictError } from './conflict';
export interface ScheduleRepository {
  list(): Promise<ClassRecord[]>;
  create(input: ClassInput, acceptedConflicts?: string): Promise<ClassRecord[]>;
  update(id: string, input: ClassInput, acceptedConflicts?: string): Promise<ClassRecord[]>;
  remove(id: string): Promise<ClassRecord[]>;
}

function isClass(value: unknown): value is ClassRecord {
  if (!value || typeof value !== 'object') return false;
  const c = value as ClassRecord;
  if (typeof c.id !== 'string' || !c.id || typeof c.courseCode !== 'string' || typeof c.courseName !== 'string'
    || (c.professorName !== null && typeof c.professorName !== 'string') || (c.room !== null && typeof c.room !== 'string')
    || typeof c.startTime !== 'string' || typeof c.endTime !== 'string' || c.source !== 'manual'
    || typeof c.createdAt !== 'string' || !c.createdAt.endsWith('Z') || !Number.isFinite(Date.parse(c.createdAt))) return false;
  return Object.keys(validateClassInput({ ...c, professorName: c.professorName ?? '', room: c.room ?? '' })).length === 0;
}

export function createDemoScheduleRepository(storage: LocalStorage, clock = () => new Date()): ScheduleRepository {
  const serial = createSerialQueue();
  async function read(): Promise<ClassRecord[]> {
    const raw = await storage.getItem(DEMO_CLASSES_KEY);
    if (raw === null) return [];
    try {
      const saved = JSON.parse(raw);
      if (saved.version !== 1 || !Array.isArray(saved.classes) || !saved.classes.every(isClass)
        || new Set(saved.classes.map((c: ClassRecord) => c.id)).size !== saved.classes.length) throw new Error();
      return saved.classes;
    } catch {
      throw new Error('Your saved schedule could not be read. It has been kept unchanged. Please try again.');
    }
  }

  function mutate(change: (classes: ClassRecord[]) => ClassRecord[]) {
    return serial(async () => {
      const classes = change(await read());
      await storage.setItem(DEMO_CLASSES_KEY, JSON.stringify({ version: 1, classes }));
      return classes;
    });
  }

  function checkConflicts(input: ClassInput, classes: ClassRecord[], excludedId?: string, accepted?: string) {
    const errors = validateClassInput(input);
    if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
    const conflicts = conflictsFor(input, classes, excludedId);
    const token = JSON.stringify([...conflicts].sort((a, b) => a.id.localeCompare(b.id)));
    if (conflicts.length && accepted !== token) throw new ScheduleConflictError(conflicts, token);
  }

  return {
    list: () => serial(read),
    create: (input, accepted) => mutate(classes => {
      checkConflicts(input, classes, undefined, accepted);
      let id: string;
      do { id = `demo-class-${clock().getTime().toString(36)}-${Math.random().toString(36).slice(2, 12)}`; }
      while (classes.some(c => c.id === id));
      return [...classes, saveClassInput(input, clock(), id)];
    }),
    update: (id, input, accepted) => mutate(classes => {
      const previous = classes.find(c => c.id === id);
      if (!previous) throw new Error('This class is no longer available. Please refresh your schedule.');
      checkConflicts(input, classes, id, accepted);
      return classes.map(c => c.id === id ? saveClassInput(input, clock(), id, c) : c);
    }),
    remove: id => mutate(classes => {
      if (!classes.some(c => c.id === id)) throw new Error('This class is no longer available. Please refresh your schedule.');
      return classes.filter(c => c.id !== id);
    }),
  };
}
