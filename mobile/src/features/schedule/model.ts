import { DEMO_TIME_ZONE, dateKey } from '../../lib/calendar-time';

export const weekdays = [
  { value: 1, short: 'Mon', name: 'Monday' },
  { value: 2, short: 'Tue', name: 'Tuesday' },
  { value: 3, short: 'Wed', name: 'Wednesday' },
  { value: 4, short: 'Thu', name: 'Thursday' },
  { value: 5, short: 'Fri', name: 'Friday' },
  { value: 6, short: 'Sat', name: 'Saturday' },
] as const;
export type ScheduleDay = 1 | 2 | 3 | 4 | 5 | 6;

// One weekly occurrence, matching the existing Class fields. No series/group ID.
export type ClassRecord = {
  id: string;
  courseCode: string;
  courseName: string;
  professorName: string | null;
  dayOfWeek: ScheduleDay;
  startTime: string;
  endTime: string;
  room: string | null;
  source: 'manual' | 'cor' | 'section';
  sectionId?: number | null;
  createdAt: string;
};
export type ClassInput = {
  courseCode: string;
  courseName: string;
  professorName: string;
  dayOfWeek: ScheduleDay;
  startTime: string;
  endTime: string;
  room: string;
};
export type ClassErrors = Partial<Record<keyof ClassInput, string>>;
export const classLimits = { courseCode: 20, courseName: 150, professorName: 100, room: 50 } as const;

export function timeMinutes(time: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function timeLabel(time: string) {
  const minutes = timeMinutes(time);
  if (minutes === null) return '';
  const h = Math.floor(minutes / 60);
  return `${h % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export function dayForDate(now: Date, zone = DEMO_TIME_ZONE): number {
  // The weekday belongs to the student's local calendar, not the UTC date.
  return new Date(`${dateKey(now, zone)}T12:00:00Z`).getUTCDay();
}

export function initialDay(now = new Date()): ScheduleDay {
  const day = dayForDate(now);
  return day === 0 ? 1 : day as ScheduleDay;
}

export function emptyClassInput(day: ScheduleDay): ClassInput {
  return { courseCode: '', courseName: '', professorName: '', dayOfWeek: day, startTime: '', endTime: '', room: '' };
}

export function classToInput(item: ClassRecord): ClassInput {
  return { courseCode: item.courseCode, courseName: item.courseName, professorName: item.professorName ?? '', dayOfWeek: item.dayOfWeek, startTime: item.startTime, endTime: item.endTime, room: item.room ?? '' };
}

export function validateClassInput(input: ClassInput): ClassErrors {
  const errors: ClassErrors = {};
  if (!input.courseCode.trim()) errors.courseCode = 'Please enter the subject code.';
  if (!input.courseName.trim()) errors.courseName = 'Please enter the subject name.';
  for (const key of ['courseCode', 'courseName', 'professorName', 'room'] as const) {
    if ([...input[key].trim()].length > classLimits[key]) errors[key] = `Please use ${classLimits[key]} characters or fewer.`;
  }
  if (!weekdays.some(d => d.value === input.dayOfWeek)) errors.dayOfWeek = 'Choose Monday through Saturday.';
  const start = timeMinutes(input.startTime), end = timeMinutes(input.endTime);
  if (start === null) errors.startTime = 'Please choose a start time.';
  if (end === null) errors.endTime = 'Please choose an end time.';
  else if (start !== null && end <= start) errors.endTime = 'End time must be after start time.';
  return errors;
}

export function saveClassInput(input: ClassInput, now: Date, id: string, previous?: ClassRecord): ClassRecord {
  const errors = validateClassInput(input);
  if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
  return {
    id, courseCode: input.courseCode.trim(), courseName: input.courseName.trim(), professorName: input.professorName.trim() || null,
    dayOfWeek: input.dayOfWeek, startTime: input.startTime, endTime: input.endTime, room: input.room.trim() || null,
    source: previous?.source ?? 'manual', createdAt: previous?.createdAt ?? now.toISOString(),
  };
}

export function conflictsFor(input: ClassInput, classes: ClassRecord[], excludingId?: string) {
  const start = timeMinutes(input.startTime), end = timeMinutes(input.endTime);
  if (start === null || end === null) return [];
  return classes.filter(c => c.id !== excludingId && c.dayOfWeek === input.dayOfWeek
    && start < (timeMinutes(c.endTime) ?? 0) && end > (timeMinutes(c.startTime) ?? 0));
}

export function classesForDay(classes: ClassRecord[], day: number) {
  return classes.filter(c => c.dayOfWeek === day).sort((a, b) => a.startTime.localeCompare(b.startTime) || a.courseName.localeCompare(b.courseName) || a.id.localeCompare(b.id));
}

// Available for the next Dashboard milestone, without implementing Dashboard UI now.
export function classesForDate(classes: ClassRecord[], date: Date, zone = DEMO_TIME_ZONE) {
  return classesForDay(classes, dayForDate(date, zone));
}
