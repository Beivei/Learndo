import { dateKey, DEMO_TIME_ZONE } from '../../lib/calendar-time';
import type { TaskRecord } from '../tasks/model';
import type { ShopState } from '../shop/repository';
import { itemByCode, DEFAULT_SOUND, DEFAULT_THEME } from '../shop/catalog';

export function initials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(word => [...word][0] ?? '').join('').toUpperCase() || 'DS';
}
// Current saved task state only. Never use these counts as authoritative first-completion history.
export function taskStatistics(tasks: TaskRecord[], now: Date) {
  const visible = tasks.filter(task => task.deletedAt === null);
  const completed = visible.filter(task => task.status === 'completed');
  const month = dateKey(now, DEMO_TIME_ZONE).slice(0, 7);
  return { saved: visible.length, completed: completed.length, unfinished: visible.length - completed.length,
    completedThisMonth: completed.filter(task => task.completedAt !== null && dateKey(new Date(task.completedAt), DEMO_TIME_ZONE).slice(0, 7) === month).length };
}
export function equipmentLabels(state: ShopState) {
  return { theme: itemByCode(state.equippedTheme ?? DEFAULT_THEME)!.name, sound: itemByCode(state.equippedSound ?? DEFAULT_SOUND)!.name };
}
// Approved catalog presentation only. No local eligibility, claiming or invented progress.
export const badgeGroups = [
  { title: 'Streak badges', unit: 'current streak days', tiers: [[7, 'Consistent Learner'], [30, 'Study Champion'], [100, 'Streak Master'], [200, 'Legendary Learner']] },
  { title: 'Task badges', unit: 'first task completions', tiers: [[10, 'Task Beginner'], [50, 'Task Master'], [100, 'Task Expert'], [250, 'Task Legend']] },
  { title: 'Focus badges', unit: 'valid completed Focus sessions', tiers: [[10, 'Focus Beginner'], [25, 'Focus Expert'], [50, 'Focus Master'], [100, 'Focus Legend']] },
  { title: 'Weekly bonus badges', unit: 'successful weekly bonuses', tiers: [[1, 'Weekly Starter'], [5, 'Weekly Achiever'], [10, 'Weekly Master'], [20, 'Weekly Champion']] },
  { title: 'On-time task badges', unit: 'first on-time completions', tiers: [[10, 'Time Keeper'], [20, 'Deadline Hero'], [50, 'Deadline Master'], [100, 'Deadline Legend']] },
] as const;
