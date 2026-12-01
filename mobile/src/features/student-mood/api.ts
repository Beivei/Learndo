import { isObject, isUtc, studentTransport } from '../student-services/http';
import type { AuthorizedRequest } from '../student-services/http';
import type { DailyMood } from './recommendations';
import { COFFEE_CUP, cosmetic } from '../student-profile/catalog';
export interface MoodWorkspace { localDate: string; choice: DailyMood | null; dismissed: boolean; serverNow: string;
  stressBreakStartedAt: string | null; stressAvailableAt: string | null; cooldownSeconds: number; notice: string | null; receivedAt: number; stressObjectCode: string | null }
export function parseMood(value: unknown): MoodWorkspace {
  if (!isObject(value) || typeof value.localDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.localDate)
    || !(value.choice === null || ['focused', 'tired', 'stressed', 'unmotivated'].includes(String(value.choice))) || typeof value.dismissed !== 'boolean' || !isUtc(value.serverNow)
    || !['stressBreakStartedAt', 'stressAvailableAt'].every(k => value[k] === null || isUtc(value[k])) || !Number.isInteger(value.cooldownSeconds) || (value.cooldownSeconds as number) < 0 || (value.cooldownSeconds as number) > 1800
    || !(value.notice === null || typeof value.notice === 'string') || !(value.stressObjectCode === undefined || value.stressObjectCode === null || value.stressObjectCode === COFFEE_CUP || cosmetic(value.stressObjectCode)?.kind === 'stressObject')) throw Error('Invalid Study Mood.');
  return { ...(value as unknown as MoodWorkspace), stressObjectCode: value.stressBreakStartedAt ? value.stressObjectCode as string ?? COFFEE_CUP : null, receivedAt: performance.now() };
}
export function stressSeconds(data: MoodWorkspace, monotonicNow: number) {
  if (!data.stressBreakStartedAt) return null;
  return Math.max(0, 15 - Math.floor((Date.parse(data.serverNow) - Date.parse(data.stressBreakStartedAt)) / 1000 + Math.max(0, monotonicNow - data.receivedAt) / 1000));
}
export function cooldownSeconds(data: MoodWorkspace, monotonicNow: number) { return Math.max(0, data.cooldownSeconds - Math.floor(Math.max(0, monotonicNow - data.receivedAt) / 1000)); }
export function createMoodApi(base: string, authorize: AuthorizedRequest, send: typeof fetch = fetch) {
  const request = studentTransport(base, authorize, { invalid_mood: 'Choose one of the four Study Moods.', mood_required: 'Choose Stressed in today’s optional Study Mood first.',
    stress_cooldown: 'Your next gentle round is available after the 30-minute cooldown.', stress_too_early: 'Your 15-second break is still running. You can exit whenever you like.' }, send);
  return { list: () => request('/study-mood', 'GET', parseMood), choose: (choice: DailyMood) => request('/study-mood/check-in', 'POST', parseMood, { choice }),
    start: (surprise = false) => request('/study-mood/stress-start-reviewed', 'POST', parseMood, { surprise }),
    act: (action: 'dismiss' | 'reopen' | 'stress-cancel' | 'stress-complete') => request('/study-mood/' + action, 'POST', parseMood) };
}
