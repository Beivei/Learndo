import { createSerialQueue } from '../../data/local-storage';
import type { LocalStorage } from '../../data/local-storage';
import { DEFAULT_SOUND, DEFAULT_THEME, itemByCode } from './catalog';
import type { ItemCode, ShopItem, SoundCode, ThemeCode } from './catalog';

export const DEMO_SHOP_KEY = '@learndo/demo-shop:v1';
export const INITIAL_DEMO_POINTS = 6000;
export interface ShopState {
  version: 1;
  balance: number;
  owned: ItemCode[];
  equippedTheme: ThemeCode | null;
  equippedSound: SoundCode | null;
  soundEffectsEnabled: boolean;
}
export const freshWallet = (): ShopState => ({ version: 1, balance: INITIAL_DEMO_POINTS, owned: [], equippedTheme: null, equippedSound: null, soundEffectsEnabled: true });
export function owns(state: ShopState, item: ShopItem) { return item.price === 0 || state.owned.includes(item.code); }
export function equipped(state: ShopState, item: ShopItem) {
  return item.kind === 'theme' ? (state.equippedTheme ?? DEFAULT_THEME) === item.code : (state.equippedSound ?? DEFAULT_SOUND) === item.code;
}
function validState(value: unknown): value is ShopState {
  if (!value || typeof value !== 'object') return false;
  const s = value as ShopState;
  if (s.version !== 1 || !Number.isSafeInteger(s.balance) || s.balance < 0 || s.balance > INITIAL_DEMO_POINTS
    || typeof s.soundEffectsEnabled !== 'boolean' || !Array.isArray(s.owned) || new Set(s.owned).size !== s.owned.length
    || !s.owned.every(code => { const item = itemByCode(code); return item && item.price > 0; })) return false;
  return (['theme', 'sound'] as const).every(kind => {
    const code = kind === 'theme' ? s.equippedTheme : s.equippedSound;
    if (code === null) return true;
    const item = itemByCode(code);
    return item?.kind === kind && owns(s, item);
  });
}
export interface ShopRepository {
  get(): Promise<ShopState>;
  purchase(code: ItemCode): Promise<ShopState>;
  equip(code: ItemCode): Promise<ShopState>;
  setSoundEffects(enabled: boolean): Promise<ShopState>;
}
export function createDemoShopRepository(storage: LocalStorage): ShopRepository {
  const serial = createSerialQueue();
  async function save(state: ShopState) {
    // One durable value: inventory, equipment and balance cannot be partly committed.
    await storage.setItem(DEMO_SHOP_KEY, JSON.stringify(state));
    return state;
  }
  async function read() {
    const raw = await storage.getItem(DEMO_SHOP_KEY);
    if (raw === null) return save(freshWallet());
    try { const state: unknown = JSON.parse(raw); if (!validState(state)) throw new Error(); return state; }
    catch { throw new Error('Your Demo Points wallet could not be read. It has been kept unchanged. Please try again.'); }
  }
  function change(action: (state: ShopState) => ShopState) {
    return serial(async () => { const state = await read(); const next = action(state); return next === state ? state : save(next); });
  }
  function item(code: string) { const found = itemByCode(code); if (!found) throw new Error('This Shop item is not available.'); return found; }
  return {
    get: () => serial(read),
    purchase: code => change(state => {
      const found = item(code);
      if (found.price === 0) throw new Error('This default is already free. Choose Equip.');
      if (owns(state, found)) throw new Error('You already own this item. No Demo Points were spent.');
      if (state.balance < found.price) throw new Error('Not enough Demo Points for this item.');
      return { ...state, balance: state.balance - found.price, owned: [...state.owned, found.code] };
    }),
    equip: code => change(state => {
      const found = item(code);
      if (!owns(state, found)) throw new Error('You need to own this item before equipping it.');
      if (equipped(state, found)) return state;
      return found.kind === 'theme' ? { ...state, equippedTheme: found.price === 0 ? null : found.code }
        : { ...state, equippedSound: found.price === 0 ? null : found.code };
    }),
    setSoundEffects: enabled => change(state => {
      if (typeof enabled !== 'boolean') throw new Error('Please choose whether sound effects are on or off.');
      return state.soundEffectsEnabled === enabled ? state : { ...state, soundEffectsEnabled: enabled };
    }),
  };
}
