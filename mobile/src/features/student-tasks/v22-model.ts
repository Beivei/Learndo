import { calendarTimestamp } from '../../lib/calendar-time';
import type { PersonalSubject } from '../schedule/personal-api';
import { weekdays } from '../schedule/model';
import { dateKey, visibleTasks } from '../tasks/model';
import type { TaskFilter, TaskInput, TaskRecord } from '../tasks/model';

const dayMs = 86400000;
export const sections = ['Overdue', 'Today', 'Upcoming', 'No due date', 'Completed'] as const;
type Section = typeof sections[number];

export function deadlineSection(task: TaskRecord, now: Date): Section {
  if (task.status === 'completed') return 'Completed';
  if (task.dueAt === null) return 'No due date';
  if (Date.parse(task.dueAt) < now.getTime()) return 'Overdue';
  return dateKey(new Date(task.dueAt), task.timeZone) === dateKey(now, task.timeZone) ? 'Today' : 'Upcoming';
}

export function taskSections(tasks: TaskRecord[], filter: TaskFilter, high: boolean, now: Date) {
  const grouped = new Map<Section, TaskRecord[]>(sections.map(section => [section, []]));
  for (const task of visibleTasks(tasks, filter, null)) {
    if (!high || task.priority === 'high') grouped.get(deadlineSection(task, now))!.push(task);
  }
  return sections.flatMap(title => {
    const data = grouped.get(title)!;
    return data.length ? [{ title, data }] : [];
  });
}

export function deadlinePresentation(task: TaskRecord, now: Date) {
  if (task.dueAt === null) return { full: 'No due date', urgency: '', tone: 'neutral', label: 'No due date' } as const;
  const timeZone = task.timeZone, due = new Date(task.dueAt);
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(due);
  const short = new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric' }).format(due);
  const full = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' }).format(due);
  const section = deadlineSection(task, now);
  const tomorrow = calendarTimestamp(dateKey(due, timeZone)) === (calendarTimestamp(dateKey(now, timeZone)) ?? 0) + dayMs;
  const urgency = section === 'Overdue' ? 'Overdue' : section === 'Today' ? 'Due today' : tomorrow && section !== 'Completed' ? 'Due tomorrow' : '';
  const tone = section === 'Completed' ? 'neutral' : section !== 'Upcoming' ? 'red' : tomorrow ? 'yellow' : 'green';
  return { full: full + ' · ' + time, urgency, tone,
    label: section === 'Overdue' ? 'Overdue · ' + short + ', ' + time
      : urgency ? urgency + ', ' + time
      : (section === 'Completed' ? '' : 'Due ') + short + ', ' + time } as const;
}

export function subjectChoices(subjects: PersonalSubject[]) {
  const counts = new Map<string, number>();
  const key = (s: PersonalSubject) => JSON.stringify([s.code, s.name]);
  for (const s of subjects) counts.set(key(s), (counts.get(key(s)) ?? 0) + 1);
  return subjects.map(s => {
    const days = weekdays.filter(day => s.meetings.some(m => m.dayOfWeek === day.value)).map(day => day.short);
    const duplicate = (counts.get(key(s)) ?? 0) > 1;
    return { id: s.id, code: s.code, name: s.name, detail: [
      days.join(' · '), duplicate ? 'Separate subject #' + s.id : '',
    ].filter(Boolean).join(' — ') };
  });
}

export function calendarMonth(date: string, offset: number) {
  const first = new Date(calendarTimestamp(date.slice(0, 7) + '-01') ?? 0);
  first.setUTCMonth(first.getUTCMonth() + offset);
  return first.toISOString().slice(0, 10);
}
export function calendarDays(month: string) {
  const days: Array<string | null> = [];
  const first = new Date(calendarTimestamp(month) ?? 0);
  const end = new Date(first);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const weekOffset = (first.getUTCDay() + 6) % 7;
  for (let i = 0; i < weekOffset; i++) days.push(null);
  for (let time = first.getTime(); time < end.getTime(); time += dayMs)
    days.push(new Date(time).toISOString().slice(0, 10));
  while (days.length % 7) days.push(null);
  return days;
}
export function taskDraftChanged(a: TaskInput, b: TaskInput) {
  return (Object.keys(a) as (keyof TaskInput)[]).some(key => a[key] !== b[key]);
}
export function taskTime(time: string | null) {
  const [h, m] = (time ?? '23:59').split(':');
  const hour = Number(h);
  return (hour % 12 || 12) + ':' + m + (hour >= 12 ? ' PM' : ' AM');
}

