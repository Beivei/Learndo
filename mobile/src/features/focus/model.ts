// Local demonstration state only. The future server remains authoritative for activity/rewards.
export const FOCUS_SECONDS = 25 * 60;
export const BREAK_SECONDS = 5 * 60;
export const EXPIRY_MS = 2 * 60 * 60 * 1000;
export const MOODS = ['focused', 'okay', 'tired'] as const;
export type FocusMood = typeof MOODS[number];
export type FocusStatus = 'running' | 'paused' | 'completed' | 'cancelled' | 'expired';

export interface FocusSession {
  id: string;
  plannedMinutes: 25;
  status: FocusStatus;
  startedAt: string;
  // Fractional seconds retain millisecond precision across quick pause/resume cycles.
  activeSeconds: number;
  lastResumedAt: string | null;
  lastStateChangedAt: string;
  endedAt: string | null;
  mood: FocusMood | null;
  expiredNoticeSeenAt: string | null;
}

export interface FocusState {
  version: 1;
  session: FocusSession | null;
  moodHandled: boolean;
  // Optional phone-only break; this is never a backend FocusSession or rewarded activity.
  break: { status: 'ready' | 'running' | 'completed' | 'skipped'; endsAt: string | null } | null;
}

export const emptyFocus = (): FocusState => ({ version: 1, session: null, moodHandled: false, break: null });
export function isActive(session: FocusSession | null) {
  return session?.status === 'running' || session?.status === 'paused';
}
export function expiryTime(session: FocusSession) { return Date.parse(session.lastStateChangedAt) + EXPIRY_MS; }
export function runningSeconds(session: FocusSession, now: Date) {
  const elapsed = session.status === 'running' && session.lastResumedAt
    ? Math.max(0, now.getTime() - Date.parse(session.lastResumedAt)) / 1000 : 0;
  return Math.min(FOCUS_SECONDS, session.activeSeconds + elapsed);
}
export function remainingSeconds(session: FocusSession | null, now: Date) {
  return session ? Math.max(0, Math.ceil(FOCUS_SECONDS - runningSeconds(session, now))) : FOCUS_SECONDS;
}
export function breakRemaining(state: FocusState, now: Date) {
  return state.break?.status === 'running' && state.break.endsAt
    ? Math.max(0, Math.ceil((Date.parse(state.break.endsAt) - now.getTime()) / 1000)) : BREAK_SECONDS;
}
export function timerLabel(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

// Only Start/Pause/Resume move lastStateChangedAt. Reading and display ticks never extend expiry.
export function reconcileFocus(state: FocusState, now: Date): FocusState {
  const s = state.session;
  if (s && isActive(s) && now.getTime() >= expiryTime(s)) {
    const end = new Date(expiryTime(s));
    return { ...state, session: { ...s, status: 'expired', activeSeconds: runningSeconds(s, end),
      lastResumedAt: null, endedAt: end.toISOString() } };
  }
  if (state.break?.status === 'running' && state.break.endsAt && now.getTime() >= Date.parse(state.break.endsAt)) {
    return { ...state, break: { ...state.break, status: 'completed' } };
  }
  return state;
}

export function shouldKeepAwake(enabled: boolean, focused: boolean, appActive: boolean, session: FocusSession | null, now: Date) {
  return enabled && focused && appActive && session?.status === 'running'
    && now.getTime() < expiryTime(session) && remainingSeconds(session, now) > 0;
}

function timestamp(x: unknown): x is string {
  return typeof x === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(x) && x.endsWith('Z') && Number.isFinite(Date.parse(x));
}
export function validFocusState(value: unknown): value is FocusState {
  if (!value || typeof value !== 'object') return false;
  const f = value as FocusState;
  if (f.version !== 1 || typeof f.moodHandled !== 'boolean') return false;
  if (f.session === null) return f.break === null && f.moodHandled === false;
  const s = f.session;
  if (!s || typeof s.id !== 'string' || !s.id || s.plannedMinutes !== 25
    || !['running', 'paused', 'completed', 'cancelled', 'expired'].includes(s.status)
    || !timestamp(s.startedAt) || !timestamp(s.lastStateChangedAt)
    || Date.parse(s.lastStateChangedAt) < Date.parse(s.startedAt)
    || !Number.isFinite(s.activeSeconds) || s.activeSeconds < 0 || s.activeSeconds > FOCUS_SECONDS
    || !(s.mood === null || MOODS.includes(s.mood))
    || !(s.expiredNoticeSeenAt === null || (s.status === 'expired' && timestamp(s.expiredNoticeSeenAt)))) return false;
  if (s.status === 'running' ? !timestamp(s.lastResumedAt) || s.lastResumedAt !== s.lastStateChangedAt : s.lastResumedAt !== null) return false;
  if (isActive(s) ? s.endedAt !== null : !timestamp(s.endedAt)) return false;
  if (s.status !== 'completed') return s.mood === null && f.break === null && !f.moodHandled;
  if (s.activeSeconds !== FOCUS_SECONDS || !f.break || !['ready', 'running', 'completed', 'skipped'].includes(f.break.status)) return false;
  if (s.mood !== null && !f.moodHandled) return false;
  return ['running', 'completed'].includes(f.break.status) ? timestamp(f.break.endsAt) : f.break.endsAt === null;
}
