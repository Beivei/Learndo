import { dateKey, timeKey } from '../../lib/calendar-time';
import { dayForDate, timeMinutes } from '../schedule/model';
import type { ClassRecord } from '../schedule/model';
import { taskStatusLabel } from '../tasks/presentation';
import { compareDeadline, dueLabel } from '../tasks/model';
import type { TaskRecord } from '../tasks/model';

// Read-only Dashboard projection. Full Tasks order, rewards and storage are unchanged.
const byDeadline = (a: TaskRecord, b: TaskRecord) => compareDeadline(a, b)
  || Date.parse(a.createdAt) - Date.parse(b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export function homeTasks(tasks: TaskRecord[], now: Date) {
  const all = tasks.filter(t => !t.deletedAt), completed = all.filter(t => t.status === 'completed').length;
  const pending = all.filter(t => t.status !== 'completed');
  const eligible = pending.filter(t => t.dueAt !== null && Date.parse(t.dueAt) >= now.getTime());
  const reserved = eligible.filter(t => t.priority === 'high').sort(byDeadline).slice(0, 2), ids = new Set(reserved.map(t => t.id));
  const selected = reserved.concat(eligible.filter(t => !ids.has(t.id)).sort(byDeadline).slice(0, 5 - reserved.length));
  return { completed, pending: pending.length, total: all.length, selected,
    overdue: pending.filter(t => t.dueAt !== null && Date.parse(t.dueAt) < now.getTime()).length };
}
export function homeSchedule(classes: ClassRecord[], now: Date, zone: string) {
  const day = dayForDate(now, zone), minute = timeMinutes(timeKey(now, zone)) ?? 0;
  const today = classes.filter(c => c.dayOfWeek === day).sort((a, b) => a.startTime.localeCompare(b.startTime)
    || a.endTime.localeCompare(b.endTime) || a.courseName.localeCompare(b.courseName) || a.id.localeCompare(b.id));
  return { todayCount: today.length, remaining: today.filter(c => (timeMinutes(c.endTime) ?? 0) > minute),
    date: new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(now) };
}
// Dashboard copy only; the shared formatter and stored default flag stay unchanged.
export function homeDeadlineLabel(task: TaskRecord, now: Date) { return dueLabel({ ...task, dueTimeIsDefault: false }, now); }
export function homeTaskLabel(task: TaskRecord, now: Date) { return taskStatusLabel(task, now); }
export function exactTaskDeadline(task: TaskRecord) {
  if (task.dueAt === null) return 'No due date';
  return new Intl.DateTimeFormat('en-US', { timeZone: task.timeZone, year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(task.dueAt));
}
export function calendarDay(now: Date, zone: string) { return dateKey(now, zone); }
export function clampHomeScroll(offset: number, content: number, viewport: number) { return Math.max(0, Math.min(offset, Math.max(0, content - viewport))); }

// The thin native ring quantizes only its drawing. Numeric counts always remain exact.
export function homeRingSlices(completed: number, total: number) {
  if (total === 0) return [];
  const split = completed === 0 ? 0 : completed === total ? 96 : Math.max(2, Math.min(94, Math.round(96 * completed / total)));
  return Array.from({ length: 96 }, (_, i) => ({ angle: i * 360 / 96 - 90,
    part: split > 0 && split < 96 && (i === 0 || i === split) ? 'gap' as const : i < split ? 'completed' as const : 'pending' as const }));
}
export function homeProgressColors(primary: string, onPrimary: string, green: string) {
  function tint(a: string, b: string, amount: number) {
    return '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - amount) + parseInt(b.slice(i, i + 2), 16) * amount).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  return { completed: tint(green, onPrimary, 0.6), pending: tint(primary, onPrimary, 0.65) };
}
