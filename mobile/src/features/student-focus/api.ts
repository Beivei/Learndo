import { isId, isObject, isUtc, studentTransport } from '../student-services/http';
import type { AuthorizedRequest } from '../student-services/http';
export const DEFAULT_FOCUS_MINUTES = 25;
export const FOCUS_PRESETS = [15, DEFAULT_FOCUS_MINUTES, 30, 45, 60] as const;
function validDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 15 && value <= 300;
}
export interface FocusView { plannedMinutes?: number; id: string; status: 'running' | 'paused' | 'completed' | 'cancelled' | 'expired'; activeSeconds: number; remainingSeconds: number;
  startedAt: string; lastStateChangedAt: string; lastResumedAt: string | null; endedAt: string | null; expiresAt: string; expiredNoticeSeenAt: string | null }
export interface FocusWorkspace { session: FocusView | null; expiredNotices: FocusView[]; serverNow: string; pointsBalance: number; focusPointsThisPeriod: number; notice: string | null; receivedAt: number }
function view(value: unknown): value is FocusView {
  if (!isObject(value)) return false;
  const minutes = value.plannedMinutes === undefined ? DEFAULT_FOCUS_MINUTES : value.plannedMinutes;
  if (!validDuration(minutes)) return false;
  const total = minutes * 60;
  if (!isId(value.id) || !['running', 'paused', 'completed', 'cancelled', 'expired'].includes(String(value.status))
    || !Number.isInteger(value.activeSeconds) || (value.activeSeconds as number) < 0 || (value.activeSeconds as number) > total
    || value.remainingSeconds !== total - (value.activeSeconds as number) || !isUtc(value.startedAt) || !isUtc(value.lastStateChangedAt) || !isUtc(value.expiresAt)
    || !['lastResumedAt', 'endedAt', 'expiredNoticeSeenAt'].every(k => value[k] === null || isUtc(value[k]))) return false;
  return value.status === 'running' ? isUtc(value.lastResumedAt) && value.endedAt === null : value.lastResumedAt === null;
}
export function parseFocus(value: unknown): FocusWorkspace {
  if (!isObject(value) || !(value.session === null || view(value.session)) || !Array.isArray(value.expiredNotices) || !value.expiredNotices.every(v => view(v) && v.status === 'expired' && v.expiredNoticeSeenAt === null)
    || !isUtc(value.serverNow) || !Number.isSafeInteger(value.pointsBalance) || !Number.isInteger(value.focusPointsThisPeriod) || (value.focusPointsThisPeriod as number) < 0 || (value.focusPointsThisPeriod as number) > 30
    || !(value.notice === null || typeof value.notice === 'string')) throw Error('Invalid Focus state.');
  return { ...(value as unknown as FocusWorkspace), receivedAt: performance.now() };
}
export function focusRemaining(data: FocusWorkspace, monotonicNow: number) {
  const s = data.session; if (!s) return DEFAULT_FOCUS_MINUTES * 60;
  const elapsed = Math.max(0, Math.floor((monotonicNow - data.receivedAt) / 1000));
  return Math.max(0, s.remainingSeconds - (s.status === 'running' ? elapsed : 0));
}
export function createFocusApi(base: string, authorize: AuthorizedRequest, send: typeof fetch = fetch) {
  const request = studentTransport(base, authorize, { focus_exists: 'You already have a Focus session. Resume it or reset it.', focus_too_early: 'Complete the planned active Focus time first.',
    invalid_focus_duration: 'Choose a duration from 15 to 300 minutes.',
    focus_changed: 'This session changed. Refresh before trying again.', focus_unavailable: 'This Focus session is not available.', focus_history_unavailable: 'Your Focus history needs checking. No duplicate reward was granted.' }, send);
  return { list: () => request('/focus', 'GET', parseFocus), start(minutes = DEFAULT_FOCUS_MINUTES) {
      if (!validDuration(minutes)) throw Error('Choose a duration from 15 to 300 minutes.');
      const path = minutes === DEFAULT_FOCUS_MINUTES ? '/focus/start' : '/focus/start/' + minutes;
      return request(path, 'POST', parseFocus);
    },
    act(id: string, action: 'pause' | 'resume' | 'complete' | 'reset' | 'dismiss-expiry') { if (!isId(id)) throw Error('Invalid session.'); return request(`/focus/${id}/${action}`, 'POST', parseFocus); } };
}
