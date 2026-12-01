import type { TaskRecord } from '../tasks/model';
import { compareDeadline, dueLabel } from '../tasks/model';
export const moodChoices = [
  { code: 'focused', label: 'Focused', icon: '🎯' }, { code: 'tired', label: 'Tired', icon: '😴' },
  { code: 'stressed', label: 'Stressed', icon: '😟' }, { code: 'unmotivated', label: 'Unmotivated', icon: '😐' },
] as const;
export type DailyMood = typeof moodChoices[number]['code'];
export function moodRecommendation(mood: DailyMood, tasks: TaskRecord[], now: Date) {
  const next = tasks.filter(t => t.deletedAt === null && t.status !== 'completed').sort((a, b) => compareDeadline(a, b)
    || Number(b.priority === 'high') - Number(a.priority === 'high') || a.id.localeCompare(b.id))[0];
  const lead = { focused: 'Ready to focus? Pick one task for the next session.', tired: 'A short rest is okay. Start with something manageable.',
    stressed: 'Take a short break, or choose one small task.', unmotivated: 'Start small: open one task and read its notes.' }[mood];
  return next ? `${lead}\nNext up: “${next.title}”${next.priority === 'high' ? ' (High priority)' : ''} · ${dueLabel(next, now)}.`
    : `${lead}\nYou have no unfinished saved tasks right now. You can rest or add what comes next.`;
}
