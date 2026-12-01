import { compareDeadline } from '../tasks/model';
import type { TaskRecord } from '../tasks/model';
import { homeTasks, calendarDay } from '../student-tasks/home-model';
import type { DailyMood } from './recommendations';
export const moodOptions = [
  { code: 'focused', label: 'Energized', emoji: '⚡', icon: 'flash-outline' },
  { code: 'tired', label: 'Tired', emoji: '😴', icon: 'moon-outline' },
  { code: 'stressed', label: 'Stressed', emoji: '😟', icon: 'cloud-outline' },
  { code: 'unmotivated', label: 'Unmotivated', emoji: '😐', icon: 'leaf-outline' },
] as const;
export type MoodSuggestion = { kind: 'task'; task: TaskRecord } | { kind: 'empty' | 'unsuitable' | 'unavailable' };
export function suggestMoodTask(mood: DailyMood, records: TaskRecord[] | null, now: Date, zone: string): MoodSuggestion {
  if (records === null) return { kind: 'unavailable' };
  const unfinished = records.filter(t => !t.deletedAt && t.status !== 'completed');
  if (!unfinished.length) return { kind: 'empty' };
  if (mood === 'focused') {
    const task = homeTasks(records, now).selected[0];
    return task ? { kind: 'task', task } : { kind: 'unsuitable' };
  }
  const localDay = (date: Date) => Date.parse(calendarDay(date, zone) + 'T00:00:00Z') / 86400000;
  const task = unfinished.filter(t => t.priority !== 'high' && t.dueAt !== null && Number.isFinite(Date.parse(t.dueAt)) && Date.parse(t.dueAt) >= now.getTime()
    && localDay(new Date(t.dueAt)) - localDay(now) >= 3).sort((a, b) => compareDeadline(a, b)
      || Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id))[0];
  return task ? { kind: 'task', task } : { kind: 'unsuitable' };
}
export function moodCopy(mood: DailyMood, result: MoodSuggestion | null) {
  if (result?.kind === 'empty') return { heading: 'You’re all caught up', body: 'It’s okay to take some time for yourself.' };
  if (result?.kind === 'unsuitable') return { heading: 'Nothing to suggest right now', body: 'No task fits this suggestion at the moment. You still have other unfinished tasks if you’d like to look.' };
  if (result?.kind === 'unavailable') return { heading: 'Tasks couldn’t load', body: 'Reconnect and refresh your tasks before requesting a suggestion.' };
  return {
    focused: { heading: 'Make the most of your energy', body: result ? 'A good place to put your energy.' : 'Want a suggestion for what to work on? It’s optional.' },
    tired: { heading: 'Take it easy', body: 'It’s okay to rest. Take the time you need.' },
    stressed: { heading: 'Take a moment', body: 'If you’d like, take a short break first. Your tasks will still be here.' },
    unmotivated: { heading: 'Start small', body: result ? 'It has some time before it’s due.' : 'Want a task with a little room before it’s due? You can skip this.' },
  }[mood];
}
