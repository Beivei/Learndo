import { AuthError } from '../auth/contracts';
import type { Badge, ProfileWorkspace } from './api';

export type ProfileOperation = { kind: 'claim' | 'equip'; id: number } | { kind: 'restore'; date: string };
export type BadgeState = 'Equipped' | 'Earned' | 'Earned · Locked' | 'Ready to claim' | 'Locked';
export type BadgeFilter = 'all' | 'earned' | 'locked';
export const badgeCategories = [
  { key: 'all', label: 'All types' }, { key: 'Default', label: 'Default' }, { key: 'Streak', label: 'Streak' },
  { key: 'Task', label: 'Tasks' }, { key: 'Focus', label: 'Focus' }, { key: 'WeeklyBonus', label: 'Weekly' }, { key: 'OnTimeTask', label: 'On time' },
] as const;

export function badgeState(badge: Badge): BadgeState {
  if (badge.equipped) return 'Equipped';
  if (badge.claimed) return badge.category === 'Streak' && !badge.eligible ? 'Earned · Locked' : 'Earned';
  return badge.canClaim ? 'Ready to claim' : 'Locked';
}

export function selectBadges(badges: Badge[], filter: BadgeFilter, category: string) {
  return badges.filter(badge => {
    const state = badgeState(badge);
    return (category === 'all' || badge.category === category)
      && (filter === 'all' || (filter === 'earned' ? badge.claimed : state === 'Locked' || state === 'Earned · Locked'));
  });
}

export function canSubmit(data: ProfileWorkspace, operation: ProfileOperation) {
  if (operation.kind === 'restore')
    return data.streak.restoresRemaining > 0 && data.streak.restorableDates.includes(operation.date);
  const badge = data.badges.find(row => row.id === operation.id);
  return !!badge && (operation.kind === 'claim' ? badge.canClaim : badgeState(badge) === 'Earned');
}

export function confirmedOutcome(operation: ProfileOperation, result: ProfileWorkspace): string | null {
  if (operation.kind === 'restore') {
    return result.notice === 'Streak day restored. No points were added.' && !result.streak.restorableDates.includes(operation.date)
      ? result.notice : null;
  }
  const badge = result.badges.find(row => row.id === operation.id);
  if (operation.kind === 'claim') return badge?.claimed ? 'Badge claimed.' : null;
  return badge?.equipped && result.appearance.badgeCode === badge.code ? 'Badge equipped.' : null;
}

export function refusedBeforeWrite(error: unknown) {
  if (!(error instanceof AuthError)) return false;
  switch (error.code) {
    case 'session_busy': return error.status === 0;
    case 'invalid_session': return error.status === 401;
    case 'badge_unavailable': return error.status === 404;
    case 'badge_not_claimed': return error.status === 403;
    case 'invalid_restore_date': return error.status === 400;
    case 'badge_locked':
    case 'restore_not_missing':
    case 'restore_expired':
    case 'restore_limit': return error.status === 409;
    default: return false;
  }
}

type Pending = Readonly<{ operation: Readonly<ProfileOperation>; stage: 'pending' | 'unconfirmed' }>;

export function createProfileOperations() {
  let owner: number | undefined, entry: Pending | null = null;
  const listeners = new Set<() => void>();
  function publish(next: Pending | null) {
    entry = next;
    listeners.forEach(listener => listener());
  }
  return {
    sync(stage: string, account: number | undefined) {
      if (stage === 'signedOut' || (stage === 'ready' && account !== owner)) {
        owner = stage === 'ready' ? account : undefined;
        publish(null);
      }
    },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    get(id: number) { return id === owner ? entry : null; },
    begin(id: number, operation: ProfileOperation) {
      if (id !== owner || entry) return null;
      const next = Object.freeze({ operation: Object.freeze({ ...operation }), stage: 'pending' as const });
      publish(next);
      return next;
    },
    settle(id: number, expected: Pending, unconfirmed: boolean) {
      if (id !== owner || entry !== expected) return false;
      publish(unconfirmed ? Object.freeze({ operation: expected.operation, stage: 'unconfirmed' }) : null);
      return true;
    },
  };
}

// Continuity across an offline reconnect, scoped to the original account and app process.
export const profileOperations = createProfileOperations();

