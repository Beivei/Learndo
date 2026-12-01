export type TaskNotice = { id: number; kind: 'success' | 'error'; message: string };
export const SUCCESS_FEEDBACK_MS = 6000;
type TimerHandle = ReturnType<typeof setTimeout>;
type Timers = { set(callback: () => void, milliseconds: number): TimerHandle; clear(handle: TimerHandle): void };

// One task-feedback lifecycle, reusing the existing Feedback view. No global notification store.
export function createTaskFeedback(publish: (notice: TaskNotice | null) => void, timers: Timers = {
  set: (callback, milliseconds) => setTimeout(callback, milliseconds), clear: handle => clearTimeout(handle),
}) {
  let notice: TaskNotice | null = null;
  let sequence = 0, timerRevision = 0, active = true;
  let timer: TimerHandle | undefined;
  function stopTimer() { timerRevision++; if (timer !== undefined) timers.clear(timer); timer = undefined; }
  function arm(id: number, milliseconds: number) {
    stopTimer();
    const revision = timerRevision;
    timer = timers.set(() => {
      if (!active || timerRevision !== revision || notice?.id !== id) return;
      timer = undefined; notice = null; publish(null);
    }, milliseconds);
  }
  function show(kind: TaskNotice['kind'], message: string) {
    if (!active) return null;
    stopTimer();
    notice = { id: ++sequence, kind, message }; publish(notice);
    if (kind === 'success') arm(notice.id, SUCCESS_FEEDBACK_MS);
    return notice.id;
  }
  return {
    success: (message: string) => show('success', message),
    error: (message: string) => show('error', message),
    extendSuccessTimeout(id: number, milliseconds: number) {
      if (!active || notice?.id !== id || notice.kind !== 'success' || !Number.isFinite(milliseconds)) return;
      arm(id, Math.min(2147483647, Math.max(SUCCESS_FEEDBACK_MS, milliseconds)));
    },
    clear() { stopTimer(); notice = null; if (active) publish(null); },
    activate() { active = true; },
    dispose() { stopTimer(); notice = null; active = false; },
  };
}
