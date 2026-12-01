import { DEMO_TIME_ZONE, calendarTimestamp, dateKey, deadlineUtc } from '../../lib/calendar-time';
import { visibleTasks } from '../tasks/model';
import type { TaskRecord } from '../tasks/model';
import { classesForDate, dayForDate } from '../schedule/model';
import type { ClassRecord } from '../schedule/model';

export function upcomingTasks(tasks: TaskRecord[]) {
  return visibleTasks(tasks, 'pending', null);
}

export function todayClasses(classes: ClassRecord[], now: Date) {
  return dayForDate(now, DEMO_TIME_ZONE) === 0 ? [] : classesForDate(classes, now, DEMO_TIME_ZONE);
}

export type DeadlineGroup = { key: string; label: string; tasks: TaskRecord[] };
export function deadlineGroups(tasks: TaskRecord[], now: Date): DeadlineGroup[] {
  const groups = new Map<string, DeadlineGroup>();
  for (const task of upcomingTasks(tasks)) {
    if (task.dueAt === null) continue;
    const due = new Date(task.dueAt), key = dateKey(due, task.timeZone);
    let group = groups.get(key);
    if (!group) {
      const difference = ((calendarTimestamp(key) ?? 0) - (calendarTimestamp(dateKey(now, task.timeZone)) ?? 0)) / 86400000;
      const prefix = difference === 0 ? 'Today' : difference === 1 ? 'Tomorrow' : difference < 0 ? 'Overdue' : null;
      const date = new Intl.DateTimeFormat('en-US', { timeZone: task.timeZone, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(due);
      group = { key, label: prefix ? `${prefix} · ${date}` : date, tasks: [] };
      groups.set(key, group);
    }
    group.tasks.push(task);
  }
  return [...groups.values()];
}

export function millisecondsUntilNextDay(now: Date) {
  const end = deadlineUtc(dateKey(now), null);
  return Math.max(1000, (end ? Date.parse(end) + 60000 : now.getTime() + 86400000) - now.getTime());
}
