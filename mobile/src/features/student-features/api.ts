import { AuthError } from '../auth/contracts';
import type { ClassInput, ClassRecord } from '../schedule/model';
import { validateClassInput } from '../schedule/model';
import { ScheduleConflictError } from '../schedule/conflict';
import { CorReviewChangedError, parseCorReview } from '../student-cor/contracts';
import { catalog } from '../shop/catalog';
import type { SoundCode, ThemeCode } from '../shop/catalog';
import { cosmetic, defaultAppearance, knownAppearance } from '../student-profile/catalog';
import type { Appearance, ShopKind } from '../student-profile/catalog';

export interface ScheduleWorkspace { classes: ClassRecord[]; timeZone: string }
import { validImages, type ImageSlot, type ProfileImages } from '../student-profile/profile-images';
export interface ServerShopItem { id: string; code: string; name: string; description: string | null; kind: ShopKind; price: number; isDefault: boolean; isActive: boolean; owned: boolean; equipped: boolean }
export interface ShopWorkspace { images?: ProfileImages; activeImageSlots?: ImageSlot[]; items: ServerShopItem[]; balance: number; equippedTheme: ThemeCode | null; equippedSound: SoundCode | null; soundEffectsEnabled: boolean; appearance: Appearance }
type Authorized = <T>(action: (token: string) => Promise<T>) => Promise<T>;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const id = (v: unknown): v is string => typeof v === 'string' && /^[1-9]\d*$/.test(v);
function validLinkedClass(c: Record<string, unknown>) {
  return typeof c.courseCode === 'string' && c.courseCode.trim().length > 0 && [...c.courseCode].length <= 20
    && typeof c.courseName === 'string' && c.courseName.trim().length > 0 && [...c.courseName].length <= 253
    && (c.room === null || typeof c.room === 'string' && [...c.room].length <= 203)
    && Number.isInteger(c.dayOfWeek) && (c.dayOfWeek as number) >= 1 && (c.dayOfWeek as number) <= 6
    && typeof c.startTime === 'string' && typeof c.endTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(c.startTime)
    && /^([01]\d|2[0-3]):[0-5]\d$/.test(c.endTime) && c.startTime < c.endTime;
}
function classes(value: unknown): ClassRecord[] {
  if (!Array.isArray(value)) throw new Error('Invalid classes');
  const ids = new Set<string>();
  for (const c of value) {
    if (!object(c) || !(id(c.id) || typeof c.id === 'string' && /^section:[1-9]\d*$/.test(c.id) && c.source === 'section' && Number.isSafeInteger(c.sectionId) && (c.sectionId as number) > 0) || ids.has(c.id) || typeof c.courseCode !== 'string' || typeof c.courseName !== 'string'
      || !(c.professorName === null || typeof c.professorName === 'string') || !(c.room === null || typeof c.room === 'string')
      || typeof c.startTime !== 'string' || typeof c.endTime !== 'string' || !['manual', 'cor', 'section'].includes(String(c.source)) || c.source === 'section' && !(typeof c.id === 'string' && c.id.startsWith('section:'))
      || typeof c.createdAt !== 'string' || !c.createdAt.endsWith('Z') || !Number.isFinite(Date.parse(c.createdAt))
      || (c.source === 'section' ? !validLinkedClass(c) : Object.keys(validateClassInput({ ...c, professorName: c.professorName ?? '', room: c.room ?? '' } as ClassInput)).length > 0)) throw new Error('Invalid class');
    ids.add(c.id);
  }
  return value as ClassRecord[];
}
export function parseSchedule(value: unknown): ScheduleWorkspace {
  if (!object(value) || typeof value.timeZone !== 'string') throw new Error('Invalid schedule');
  new Intl.DateTimeFormat('en', { timeZone: value.timeZone });
  return { classes: classes(value.classes), timeZone: value.timeZone };
}
export function parseShop(value: unknown): ShopWorkspace {
  if (!object(value) || !Array.isArray(value.items) || !Number.isSafeInteger(value.balance) || (value.balance as number) < 0
    || typeof value.soundEffectsEnabled !== 'boolean') throw new Error('Invalid Shop');
  const ids = new Set<string>(), codes = new Set<string>();
  for (const item of value.items) {
    if (!object(item) || !id(item.id) || ids.has(item.id) || typeof item.code !== 'string' || codes.has(item.code)
      || typeof item.name !== 'string' || !item.name.trim() || !(item.description === null || typeof item.description === 'string')
      || !['theme', 'sound', 'nameDesign', 'nameplate', 'profileBall', 'banner', 'stressObject'].includes(String(item.kind))
      || item.kind !== 'theme' && item.kind !== 'sound' && cosmetic(item.code)?.kind !== item.kind || !Number.isSafeInteger(item.price) || (item.price as number) < 0
      || !['isDefault', 'isActive', 'owned', 'equipped'].every(k => typeof item[k] === 'boolean')
      || item.equipped && !item.owned || item.isDefault && (!item.owned || item.price !== 0)) throw new Error('Invalid Shop item');
    ids.add(item.id); codes.add(item.code);
  }
  for (const [key, kind] of [['equippedTheme', 'theme'], ['equippedSound', 'sound']] as const) {
    const code = value[key];
    if (code !== null && (!catalog.some(c => c.code === code && c.kind === kind)
      || !value.items.some(i => i.code === code && i.kind === kind && i.owned && i.equipped))) throw new Error('Invalid equipment');
  }
  const appearance = value.appearance ?? defaultAppearance;
  if (!knownAppearance(appearance)) throw new Error('Invalid appearance');
  for (const kind of ['nameDesign', 'nameplate', 'profileBall', 'banner', 'stressObject'] as const) {
    const code = appearance[kind];
    if (code !== null && !value.items.some(i => i.code === code && i.kind === kind && i.owned && i.equipped)) throw new Error('Invalid appearance ownership');
  }
  if (value.images != null && !validImages(value.images)) throw Error('Invalid profile images');
  if (value.activeImageSlots !== undefined) {
    const slots = value.activeImageSlots;
    if (!Array.isArray(slots) || new Set(slots).size !== slots.length ||
      slots.some((slot: unknown) => (slot !== 'banner' && slot !== 'profileBall') || appearance[slot] !== null ||
        (value.items as ServerShopItem[]).some(item => item.kind === slot && item.equipped))) throw Error('Invalid active appearance');
    if (validImages(value.images)) {
      for (const slot of ['banner', 'profileBall'] as const) {
        if (!!value.images[slot]?.active !== slots.includes(slot)) throw Error('Inconsistent profile images');
      }
    }
  }
  return { ...value, appearance } as unknown as ShopWorkspace;
}
export function createStudentFeaturesApi(baseUrl: string, authorize: Authorized, send: typeof fetch = fetch, images = false) {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/' || base.search || base.hash) throw Error('Trusted HTTPS is required.');
  async function request<T>(path: string, method: string, parse: (value: unknown) => T, input?: object): Promise<T> {
    return authorize(async token => {
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 35_000);
      try {
        const response = await send(base.origin + '/api/' + path, { method, headers: { Accept: 'application/json', ...(images ? { 'X-LearnDO-Profile-Images': '1' } : {}), 'X-LearnDO-Stress-Catalog': '2', Authorization: 'Bearer ' + token, 'X-LearnDO-Linked-Schedule': '1', 'X-LearnDO-Expanded-Shop': '1',
          ...(input ? { 'Content-Type': 'application/json' } : {}) }, body: input ? JSON.stringify(input) : undefined,
          cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal });
        const raw = await response.text(); if (raw.length > 2_000_000) throw new Error('Response too large');
        const data: unknown = JSON.parse(raw);
        if (!response.ok) {
          if (response.status === 409 && object(data) && data.code === 'cor_review_changed') throw new CorReviewChangedError(parseCorReview(data.review));
          if (response.status === 409 && object(data) && data.code === 'class_overlap' && typeof data.reviewToken === 'string' && /^[A-F0-9]{64}$/.test(data.reviewToken))
            throw new ScheduleConflictError(classes(data.conflicts), data.reviewToken);
          const code = object(data) && typeof data.code === 'string' ? data.code : 'feature_unavailable';
          const messages: Record<string, string> = { invalid_class: 'Check the class fields, weekday and start/end times.', class_unavailable: 'This meeting is no longer available. Refresh your schedule.',
            insufficient_points: 'Not enough points yet. No points were spent.', item_not_owned: 'Buy this item before equipping it.', item_unavailable: 'This item is not available. Refresh the Shop.',
            price_changed: 'The price changed. Refresh the Shop before buying. No points were spent.', invalid_equipment: 'Choose an item to equip.', shop_history_unavailable: 'Your purchase history needs checking. No points were spent.', invalid_session: 'Your session ended. Please sign in again.' };
          throw new AuthError(code, messages[code] ?? 'Your change could not be confirmed. Reconnect and refresh before trying again.', response.status);
        }
        try { return parse(data); } catch { throw new AuthError('invalid_response', 'LearnDO returned unexpected data. Please refresh.'); }
      } catch (e) {
        if (e instanceof AuthError || e instanceof ScheduleConflictError || e instanceof CorReviewChangedError) throw e;
        throw new AuthError('network', "Couldn't connect. Check your Wi-Fi and try again.");
      } finally { clearTimeout(timer); }
    });
  }
  const itemPath = (value: string) => { if (!id(value)) throw Error('Invalid record.'); return '/' + value; };
  return {
    schedule: { list: () => request('schedule', 'GET', parseSchedule),
      reviewCor: (meetings: ClassInput[]) => request('schedule/cor/review', 'POST', parseCorReview, { meetings }) },
    shop: { list: () => request('shop', 'GET', parseShop),
      image: (slot: ImageSlot, expectedDigest: string | null, pixels?: string) =>
        request('profile/images/' + slot, 'PUT', parseShop, { expectedDigest, pixels }),
      purchase: (value: string, expectedPrice: number) => {
        if (!Number.isSafeInteger(expectedPrice) || expectedPrice < 0) throw Error('Invalid price.');
        return request('shop/items' + itemPath(value) + '/purchase-reviewed', 'POST', parseShop, { expectedPrice });
      },
      equip: (kind: ShopKind, itemId: string | null) => request('shop/equip', 'POST', parseShop, { kind, itemId: itemId === null ? null : Number(itemPath(itemId).slice(1)) }),
      setSoundEffects: (enabled: boolean) => request('shop/sound-effects', 'POST', parseShop, { enabled }) },
  };
}
