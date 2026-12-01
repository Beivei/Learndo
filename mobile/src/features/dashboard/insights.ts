import { calendarTimestamp, dateKey, DEMO_TIME_ZONE, timeKey } from '../../lib/calendar-time';
import { classesForDate, timeMinutes } from '../schedule/model';
import type { ClassRecord } from '../schedule/model';
import { todayClasses, upcomingTasks } from './model';
import type { TaskRecord } from '../tasks/model';
import { isTaskOverdue } from '../tasks/presentation';

// Preserve the existing public import without making Tasks depend on Dashboard.
export { millisecondsUntilNextMinute } from '../tasks/presentation';

export function partitionHomeTasks(tasks: TaskRecord[], now: Date) {
  const unfinished = upcomingTasks(tasks);
  return { overdue: unfinished.filter(task => isTaskOverdue(task, now)), upcoming: unfinished.filter(task => !isTaskOverdue(task, now)) };
}

// Read-only: overdue work stays visible separately; priority breaks identical-deadline ties only.
export function nextTaskSuggestion(tasks: TaskRecord[], now: Date) {
  const task = partitionHomeTasks(tasks, now).upcoming[0];
  if (!task || task.dueAt === null) return null;
  const due = new Date(task.dueAt);
  const reason = dateKey(due, task.timeZone) === dateKey(now, task.timeZone) ? 'Due today. This is your earliest upcoming deadline.'
    : 'Your earliest upcoming deadline. Start here if you want to work ahead.';
  return { task, reason };
}

export function nextClassMeeting(classes: ClassRecord[], now: Date) {
  const today = calendarTimestamp(dateKey(now, DEMO_TIME_ZONE));
  if (today === null) return null;
  const minute = timeMinutes(timeKey(now, DEMO_TIME_ZONE)) ?? 0;
  // Include next week's same weekday if all of today's meetings have ended.
  for (let offset = 0; offset <= 7; offset++) {
    const localDate = new Date(today + offset * 86400000 + 12 * 3600000);
    for (const meeting of classesForDate(classes, localDate, DEMO_TIME_ZONE)) {
      const start = timeMinutes(meeting.startTime), end = timeMinutes(meeting.endTime);
      if (start === null || end === null || (offset === 0 && end <= minute)) continue;
      return { meeting, dayOffset: offset, happeningNow: offset === 0 && start <= minute,
        dayLabel: offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : new Intl.DateTimeFormat('en-US', {
          timeZone: DEMO_TIME_ZONE, weekday: 'long', month: 'short', day: 'numeric',
        }).format(localDate) };
    }
  }
  return null;
}

export function todayClassRows(classes: ClassRecord[], now: Date) {
  const selected = nextClassMeeting(classes, now);
  return todayClasses(classes, now).map(meeting => ({ meeting,
    highlight: selected?.dayOffset === 0 && selected.meeting.id === meeting.id ? selected.happeningNow ? 'current' as const : 'next' as const : null,
  }));
}
