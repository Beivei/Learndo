import { validImages, type ProfileImages } from './profile-images';
import { AuthError } from '../auth/contracts';
import { knownAppearance } from './catalog';
import type { Appearance } from './catalog';

export interface Badge { id: number; code: string; name: string; description: string | null; category: string; requiredCount: number; progress: number; isDefault: boolean; claimed: boolean; eligible: boolean; canClaim: boolean; equipped: boolean }
export interface ProfileWorkspace { images?: ProfileImages; name: string; localDate: string; serverNow: string; appearance: Appearance; streak: { current: number; longest: number; restoresRemaining: number; restoreMonth: string; restorableDates: string[] }; badges: Badge[]; notice: string | null }
type Authorized = <T>(action: (token: string) => Promise<T>) => Promise<T>;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= 1_000_000_000;
const date = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
export function parseProfile(v: unknown): ProfileWorkspace {
  if (!obj(v) || (v.images != null && !validImages(v.images)) || typeof v.name !== 'string' || !v.name.trim() || [...v.name].length > 200 || !date(v.localDate)
    || typeof v.serverNow !== 'string' || !v.serverNow.endsWith('Z') || !Number.isFinite(Date.parse(v.serverNow)) || !knownAppearance(v.appearance)
    || !obj(v.streak) || !count(v.streak.current) || !count(v.streak.longest) || (v.streak.longest as number) < (v.streak.current as number)
    || !count(v.streak.restoresRemaining) || (v.streak.restoresRemaining as number) > 3 || !date(v.streak.restoreMonth) || !v.streak.restoreMonth.endsWith('-01')
    || !Array.isArray(v.streak.restorableDates) || v.streak.restorableDates.length > 3 || new Set(v.streak.restorableDates).size !== v.streak.restorableDates.length || !v.streak.restorableDates.every(d => date(d) && d < (v.localDate as string))
    || !Array.isArray(v.badges) || v.badges.length > 100 || !(v.notice === null || typeof v.notice === 'string')) throw Error('Invalid Profile');
  const ids = new Set<number>(), codes = new Set<string>();
  for (const b of v.badges) {
    if (!obj(b) || !count(b.id) || b.id === 0 || ids.has(b.id as number) || typeof b.code !== 'string' || !/^badge_[a-z0-9_]{1,44}$/.test(b.code) || codes.has(b.code)
      || typeof b.name !== 'string' || !b.name.trim() || !(b.description === null || typeof b.description === 'string')
      || !['Default', 'Streak', 'Task', 'Focus', 'WeeklyBonus', 'OnTimeTask'].includes(String(b.category)) || !count(b.requiredCount) || !count(b.progress)
      || !['isDefault', 'claimed', 'eligible', 'canClaim', 'equipped'].every(k => typeof b[k] === 'boolean')
      || b.canClaim && (b.claimed || !b.eligible) || b.equipped && (!b.claimed || b.category === 'Streak' && !b.eligible)) throw Error('Invalid badge');
    ids.add(b.id as number); codes.add(b.code);
  }
  const appearance = v.appearance;
  if (v.badges.filter(b => b.equipped).length !== 1 || !v.badges.some(b => b.equipped && b.code === appearance.badgeCode)) throw Error('Invalid equipped badge');
  return v as unknown as ProfileWorkspace;
}
export function createProfileApi(baseUrl: string, authorize: Authorized, send: typeof fetch = fetch, images = false) {
  const base = new URL(baseUrl); if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/' || base.search || base.hash) throw Error('Trusted HTTPS is required.');
  async function request(path = '', input?: object) {
    return authorize(async token => {
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 35_000);
      try {
        const response = await send(base.origin + '/api/profile' + path, { method: path ? 'POST' : 'GET', headers: { Accept: 'application/json', ...(images ? { 'X-LearnDO-Profile-Images': '1' } : {}), Authorization: 'Bearer ' + token, ...(input ? { 'Content-Type': 'application/json' } : {}) }, body: input ? JSON.stringify(input) : undefined, credentials: 'omit', cache: 'no-store', redirect: 'error', signal: controller.signal });
        if (response.status === 401) throw new AuthError('invalid_session', 'Please sign in again.', 401);
        const text = await response.text(); if (text.length > 1_000_000) throw Error('Oversized response'); const value: unknown = JSON.parse(text);
        if (!response.ok) {
          const code = obj(value) && typeof value.code === 'string' ? value.code : 'profile_unavailable';
          const messages: Record<string, string> = { badge_unavailable: "This badge isn't available. Refresh your Profile.", badge_locked: "You haven't reached this badge's current milestone yet.", badge_not_claimed: 'Claim this badge before equipping it.', invalid_restore_date: 'Choose a missed day shown in Profile.', restore_not_missing: 'That day already has study activity.', restore_expired: "That day's restore window has ended. Refresh your Profile.", restore_limit: "You've used this month's three restores.", invalid_session: 'Please sign in again.' };
          throw new AuthError(code, messages[code] ?? "We couldn't confirm that change. Refresh before trying again.", response.status);
        }
        try { return parseProfile(value); } catch { throw new AuthError('invalid_response', "Profile couldn't load. Try again."); }
      } catch (e) { if (e instanceof AuthError) throw e; throw new AuthError('network', "Couldn't connect. Check your Wi-Fi and try again."); }
      finally { clearTimeout(timer); }
    });
  }
  return { list: () => request(), claim: (id: number) => { if (!Number.isSafeInteger(id) || id <= 0) throw Error('Invalid badge'); return request(`/badges/${id}/claim`, {}); },
    equip: (badgeId: number | null) => { if (badgeId !== null && (!Number.isSafeInteger(badgeId) || badgeId <= 0)) throw Error('Invalid badge'); return request('/badge', { badgeId }); },
    restore: (day: string) => { if (!date(day)) throw Error('Invalid restore date'); return request('/restore', { date: day }); } };
}
