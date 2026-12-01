import { createSerialQueue } from '../../data/local-storage';
import type { LocalStorage } from '../../data/local-storage';
import { BREAK_SECONDS, FOCUS_SECONDS, emptyFocus, isActive, reconcileFocus, runningSeconds, validFocusState, MOODS } from './model';
import type { FocusMood, FocusState } from './model';

export const DEMO_FOCUS_KEY = '@learndo/demo-focus:v1';
export interface FocusRepository {
  get(): Promise<FocusState>;
  start(): Promise<FocusState>;
  pause(id: string): Promise<FocusState>;
  resume(id: string): Promise<FocusState>;
  reset(id: string): Promise<FocusState>;
  complete(id: string): Promise<FocusState>;
  setMood(id: string, mood: FocusMood | null): Promise<FocusState>;
  startBreak(id: string): Promise<FocusState>;
  skipBreak(id: string): Promise<FocusState>;
  dismissExpired(id: string): Promise<FocusState>;
}

export function createDemoFocusRepository(storage: LocalStorage, clock = () => new Date()): FocusRepository {
  const serial = createSerialQueue();
  async function read(): Promise<FocusState> {
    const raw = await storage.getItem(DEMO_FOCUS_KEY);
    if (raw === null) return emptyFocus();
    try {
      const data: unknown = JSON.parse(raw);
      if (!validFocusState(data)) throw new Error();
      return data;
    } catch { throw new Error('Your saved Focus session could not be read. It has been kept unchanged. Please try again.'); }
  }
  async function save(state: FocusState) {
    await storage.setItem(DEMO_FOCUS_KEY, JSON.stringify(state));
    return state;
  }
  function perform(change?: (state: FocusState, now: Date) => FocusState) {
    return serial(async () => {
      const original = await read();
      const now = clock();
      const state = reconcileFocus(original, now);
      // Legitimate lazy expiry/break cleanup persists even when a stale action is refused.
      if (state !== original) await save(state);
      if (!change) return state;
      const next = change(state, now);
      return next === state ? state : save(next);
    });
  }
  function session(state: FocusState, id: string, allowed: string[]) {
    if (!state.session || state.session.id !== id || !allowed.includes(state.session.status)) {
      throw new Error('This Focus session changed or expired. Please refresh.');
    }
    return state.session;
  }
  return {
    get: () => perform(),
    start: () => perform((state, now) => {
      if (isActive(state.session)) throw new Error('You already have a Focus session. Resume it or reset it.');
      if (state.session?.status === 'expired' && state.session.expiredNoticeSeenAt === null) throw new Error('Please dismiss the expired-session notice before starting again.');
      if (state.break?.status === 'running') throw new Error('Finish or skip your break before starting another Focus session.');
      const stamp = now.toISOString();
      return { version: 1, moodHandled: false, break: null, session: {
        id: `focus-demo-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 12)}`, plannedMinutes: 25,
        status: 'running', startedAt: stamp, activeSeconds: 0, lastResumedAt: stamp,
        lastStateChangedAt: stamp, endedAt: null, mood: null, expiredNoticeSeenAt: null,
      } };
    }),
    pause: id => perform((state, now) => {
      const s = session(state, id, ['running']);
      const activeSeconds = runningSeconds(s, now);
      if (activeSeconds >= FOCUS_SECONDS) throw new Error('Your 25 minutes are ready. Tap Complete Focus.');
      return { ...state, session: { ...s, activeSeconds, status: 'paused', lastResumedAt: null, lastStateChangedAt: now.toISOString() } };
    }),
    resume: id => perform((state, now) => {
      const s = session(state, id, ['paused']);
      return { ...state, session: { ...s, status: 'running', lastResumedAt: now.toISOString(), lastStateChangedAt: now.toISOString() } };
    }),
    reset: id => perform((state, now) => {
      const s = session(state, id, ['running', 'paused']);
      return { ...state, session: { ...s, status: 'cancelled', activeSeconds: runningSeconds(s, now), lastResumedAt: null, endedAt: now.toISOString() } };
    }),
    complete: id => perform((state, now) => {
      const s = session(state, id, ['running', 'paused']);
      if (runningSeconds(s, now) < FOCUS_SECONDS) throw new Error('Finish 25 minutes of running focus time before completing.');
      return { ...state, session: { ...s, status: 'completed', activeSeconds: FOCUS_SECONDS, lastResumedAt: null, endedAt: now.toISOString() }, break: { status: 'ready', endsAt: null } };
    }),
    setMood: (id, mood) => perform(state => {
      const s = session(state, id, ['completed']);
      if (mood !== null && !MOODS.includes(mood)) throw new Error('Choose Focused, Okay or Tired, or skip.');
      if (state.moodHandled) return state;
      return { ...state, moodHandled: true, session: { ...s, mood } };
    }),
    startBreak: id => perform((state, now) => {
      session(state, id, ['completed']);
      if (state.break?.status !== 'ready') throw new Error('This break has already started or ended. Please refresh.');
      return { ...state, break: { status: 'running', endsAt: new Date(now.getTime() + BREAK_SECONDS * 1000).toISOString() } };
    }),
    skipBreak: id => perform(state => {
      session(state, id, ['completed']);
      if (!state.break || !['ready', 'running'].includes(state.break.status)) return state;
      return { ...state, break: { status: 'skipped', endsAt: null } };
    }),
    dismissExpired: id => perform((state, now) => {
      const s = session(state, id, ['expired']);
      return s.expiredNoticeSeenAt ? state : { ...state, session: { ...s, expiredNoticeSeenAt: now.toISOString() } };
    }),
  };
}
