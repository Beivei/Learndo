export const catalog = [
  { code: 'theme_classic_blue', name: 'Classic Blue', kind: 'theme', price: 0, description: 'The original LearnDO blue and white.' },
  { code: 'theme_lavender_dreams', name: 'Lavender Dreams', kind: 'theme', price: 250, description: 'Soft lavender, with a little room to dream.' },
  { code: 'theme_mint_breeze', name: 'Mint Breeze', kind: 'theme', price: 300, description: 'Fresh mint accents for a clear workspace.' },
  { code: 'theme_cosmic_galaxy', name: 'Cosmic Galaxy', kind: 'theme', price: 3000, description: 'A quiet galaxy in dark navy and purple.' },
  { code: 'sound_classic_ding', name: 'Classic Ding', kind: 'sound', price: 0, description: 'A short, pleasant completion tone.' },
  { code: 'sound_bubble_pop', name: 'Bubble Pop', kind: 'sound', price: 100, description: 'A soft, playful pop.' },
  { code: 'sound_gentle_chimes', name: 'Gentle Chimes', kind: 'sound', price: 200, description: 'A few calm, clear chimes.' },
  { code: 'sound_pixel_level_up', name: 'Pixel Level Up', kind: 'sound', price: 300, description: 'A bright retro progression.' },
  { code: 'sound_victory_fanfare', name: 'Victory Fanfare', kind: 'sound', price: 400, description: 'A brief celebratory cue.' },
  { code: 'sound_cosmic_echo', name: 'Cosmic Echo', kind: 'sound', price: 600, description: 'A soft space-like shimmer.' },
] as const;
export type ShopItem = typeof catalog[number];
export type ItemCode = ShopItem['code'];
export type ThemeCode = Extract<ShopItem, { kind: 'theme' }>['code'];
export type SoundCode = Extract<ShopItem, { kind: 'sound' }>['code'];
export const itemByCode = (code: string) => catalog.find(item => item.code === code);
export const DEFAULT_THEME: ThemeCode = 'theme_classic_blue';
export const DEFAULT_SOUND: SoundCode = 'sound_classic_ding';
