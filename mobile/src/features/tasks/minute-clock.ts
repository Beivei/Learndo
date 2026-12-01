import { millisecondsUntilNextMinute } from './presentation';

type Handle = ReturnType<typeof setTimeout>;
type Timers = { set(callback: () => void, milliseconds: number): Handle; clear(handle: Handle): void };

// Presentation time only: no repository reads, storage writes or background polling.
export function createMinuteClock(publish: (now: Date) => void, clock = () => new Date(), timers: Timers = {
  set: (callback, milliseconds) => setTimeout(callback, milliseconds), clear: handle => clearTimeout(handle),
}) {
  let focused = false, active = false, revision = 0;
  let timer: Handle | undefined;
  function cancel() { revision++; if (timer !== undefined) timers.clear(timer); timer = undefined; }
  function arm() {
    cancel();
    const expected = revision;
    timer = timers.set(() => {
      if (revision !== expected || !focused || !active) return;
      timer = undefined; publish(clock()); arm();
    }, millisecondsUntilNextMinute(clock()));
  }
  return {
    update(nextFocused: boolean, nextActive: boolean) {
      if (nextFocused === focused && nextActive === active) return;
      const gainedFocus = nextFocused && !focused, wasEnabled = focused && active;
      focused = nextFocused; active = nextActive;
      if (!focused || !active) { cancel(); if (gainedFocus) publish(clock()); return; }
      if (gainedFocus || !wasEnabled) { publish(clock()); arm(); }
    },
    stop() { focused = false; active = false; cancel(); },
  };
}
