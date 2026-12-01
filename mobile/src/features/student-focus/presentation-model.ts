import type { FocusWorkspace } from './api';
import { focusRemaining } from './api';
export function resetStillAllowed(data: FocusWorkspace, id: string, openedAt: number, now: number) {
  const s = data.session;
  return now - openedAt >= 350 && s?.id === id && (s.status === 'running' || s.status === 'paused')
    && focusRemaining(data, now) > 0 && Date.parse(s.expiresAt) > Date.parse(data.serverNow) + Math.max(0, now - data.receivedAt);
}
export function completionCopy(notice: string | null) {
  // Only acknowledged server text identifies this completion's award. Aggregate balances do not.
  if (notice === 'Focus complete. +10 points. A short break is ready when you are.') return 'Points gained: 10';
  if (notice?.includes('Daily Focus points limit reached')) return 'Point cap reached.';
  return 'Points already recorded.';
}
