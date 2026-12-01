import type { SoundCode } from './catalog';

export interface SoundStatus {
  isLoaded: boolean;
  playing: boolean;
  error?: string | null;
  duration?: number;
  playbackState?: string;
  mute?: boolean;
  didJustFinish?: boolean;
  currentTime?: number;
  volume?: number;
  muted?: boolean;
  paused?: boolean;
}
export interface SoundHandle {
  status(): SoundStatus;
  subscribe(listener: (status: SoundStatus) => void): { remove(): void };
  pause(): void;
  play(): void;
  remove(): void;
}
export interface SoundPort { configure(code: SoundCode): Promise<void>; create(code: SoundCode): SoundHandle | Promise<SoundHandle> }
export interface SoundEvent { code: SoundCode; phase: string; generation?: number; status?: SoundStatus; detail?: string }
interface SoundOptions {
  report?(event: SoundEvent): void;
  schedule?(callback: () => void, milliseconds: number): () => void;
}
export function soundRequestAllowed(enabled: boolean | undefined, appState: string | null) {
  return enabled === true && appState === 'active';
}

// Play only after readiness, observe async native failures, and invalidate every delayed action on Stop.
export function createSoundController(port: SoundPort, onError: (error: Error) => void, options: SoundOptions = {}) {
  let generation = 0;
  let current: { handle: SoundHandle; subscription?: { remove(): void }; requested: boolean; observed: boolean } | null = null;
  let cancelTimer: (() => void) | undefined;
  let lastCode: SoundCode = 'sound_classic_ding';
  const schedule = options.schedule ?? ((callback, ms) => { const timer = setTimeout(callback, ms); return () => clearTimeout(timer); });
  function clearTimer() { cancelTimer?.(); cancelTimer = undefined; }
  function dispose(handle: SoundHandle) { try { handle.pause(); } finally { handle.remove(); } }
  function release() {
    clearTimer();
    const old = current;
    current = null;
    if (old) { try { old.subscription?.remove(); } finally { dispose(old.handle); } }
  }
  function report(phase: string, status?: SoundStatus, detail?: string) { options.report?.({ code: lastCode, phase, generation, status, detail }); }
  function fail(ticket: number, cause: unknown) {
    if (ticket !== generation) return;
    ++generation;
    const error = cause instanceof Error ? cause : new Error(String(cause));
    try { release(); } catch { /* Preserve the original playback failure. */ }
    report('error', undefined, error.message);
    onError(error);
  }
  return {
    async play(code: SoundCode) {
      const ticket = ++generation;
      lastCode = code;
      try {
        release();
        report('configuring');
        cancelTimer = schedule(() => fail(ticket, new Error('The sound did not finish loading. Please try again.')), 15000);
        await port.configure(code);
        if (ticket !== generation) return;
        report('loading-asset');
        const handle = await port.create(code);
        if (ticket !== generation) { dispose(handle); return; }
        const record = { handle, requested: false, observed: false, subscription: undefined as { remove(): void } | undefined };
        current = record;
        function statusChanged(status: SoundStatus) {
          if (ticket !== generation || current !== record) return;
          try {
            report('status', status);
            if (status.error) { fail(ticket, new Error(status.error)); return; }
            if (status.didJustFinish) { report('finished', status); release(); return; }
            if (status.playing) {
              if (!record.observed) { record.observed = true; clearTimer(); report('playing', status); }
              return;
            }
            if (status.isLoaded && !record.requested) {
              record.requested = true;
              clearTimer();
              report('ready', status);
              // A native Play call can be silently suppressed by system audio settings.
              cancelTimer = schedule(() => {
                if (ticket !== generation || current !== record) return;
                try { report('start-timeout-snapshot', handle.status()); }
                catch { report('start-timeout-snapshot-unavailable'); }
                fail(ticket, new Error('The sound did not start. Check phone Sound mode and media volume, then try again.'));
              }, 3000);
              report('play-requested', status);
              handle.play();
            }
          } catch (error) { fail(ticket, error); }
        }
        const subscription = handle.subscribe(statusChanged);
        if (current === record && ticket === generation) {
          record.subscription = subscription;
          statusChanged(handle.status()); // Also handles a file loaded before listener registration.
        } else subscription.remove();
      } catch (error) { fail(ticket, error); }
    },
    stop(reason: unknown = 'requested') {
      ++generation;
      try { release(); report('stopped', undefined, typeof reason === 'string' ? reason : 'requested'); }
      catch (cause) { onError(cause instanceof Error ? cause : new Error(String(cause))); }
    },
  };
}
