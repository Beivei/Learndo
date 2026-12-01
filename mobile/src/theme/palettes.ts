import { classicBlue } from './classic-blue';
import type { ThemeCode } from '../features/shop/catalog';

export interface AppPalette {
  code: ThemeCode;
  name: string;
  dark: boolean;
  primary: string;
  header: string;
  accent: string;
  page: string;
  card: string;
  surface: string;
  text: string;
  muted: string;
  heading: string;
  border: string;
  onPrimary: string;
}
export const palettes: Record<ThemeCode, AppPalette> = {
  theme_classic_blue: { code: 'theme_classic_blue', name: 'Classic Blue', dark: false, ...classicBlue.colors, primary: classicBlue.colors.primary,
    header: classicBlue.colors.primary, accent: classicBlue.colors.primary, surface: '#FFFFFF', onPrimary: '#FFFFFF' },
  theme_lavender_dreams: { code: 'theme_lavender_dreams', name: 'Lavender Dreams', dark: false, primary: '#6240A0', header: '#6240A0', accent: '#6240A0', page: '#EEE7FA', card: '#E4D8F7', surface: '#FFFFFF', text: '#261A39', muted: '#5F4F72', heading: '#513188', border: '#C2B0DB', onPrimary: '#FFFFFF' },
  theme_mint_breeze: { code: 'theme_mint_breeze', name: 'Mint Breeze', dark: false, primary: '#17624C', header: '#17624C', accent: '#17624C', page: '#E0F3EA', card: '#CFE9DC', surface: '#FFFFFF', text: '#172E26', muted: '#486356', heading: '#155D47', border: '#8EBDA7', onPrimary: '#FFFFFF' },
  theme_cosmic_galaxy: { code: 'theme_cosmic_galaxy', name: 'Cosmic Galaxy', dark: true, primary: '#6A48A8', header: '#241E48', accent: '#D3C1FF', page: '#101126', card: '#25213F', surface: '#191A31', text: '#F5F2FF', muted: '#C3BBD5', heading: '#D3C1FF', border: '#756D94', onPrimary: '#FFFFFF' },
};

// Adapt only presentation colors in the existing Classic Blue styles. Layout and business logic stay intact.
export function themeColor(theme: AppPalette, color: string, property = 'color'): string {
  if (theme.code === 'theme_classic_blue') return color;
  const original = color.toUpperCase();
  const background = property.toLowerCase().includes('background');
  const border = property.toLowerCase().includes('border');
  if (original === '#FFFFFF') return background ? theme.surface : theme.onPrimary;
  if (original === '#2142B1') return background ? theme.primary : theme.accent;
  if (original === '#72A9EB') return theme.page;
  if (original === '#9CC8FF') return theme.card;
  if (original === '#005BAA') return theme.heading;
  if (original === '#0D1B2A') return theme.text;
  if (['#53657D', '#63748B', '#344B65', '#24476E'].includes(original)) return theme.muted;
  if (['#DCE8FA', '#9CB5D6', '#8DBCF5', '#A4B4C9'].includes(original)) return theme.border;
  if (['#EEF5FF', '#EAF2FF', '#D8E9FF', '#8FC5FF', '#9CCFFF', '#C5DFFF'].includes(original)) return theme.card;
  if (original === '#2588EC') return theme.primary;
  if (['#CADCFF', '#C9DCFF'].includes(original)) return theme.dark ? '#DAD2F2' : '#FFFFFF';
  // Preserve urgency dot hues. Only text shades brighten in the dark palette for readable contrast.
  if (theme.dark && !background) {
    if (['#A51424', '#AF1831', '#C51E30'].includes(original)) return '#FF97A7';
    if (['#146134', '#008A3B'].includes(original)) return '#75DEAA';
    if (['#806000', '#8E5A00'].includes(original)) return '#FFE070';
  }
  if (border && original === '#2588EC') return theme.border;
  return color;
}
export function colorStyles<T extends Record<string, object>>(styles: T, theme: AppPalette): T {
  return Object.fromEntries(Object.entries(styles).map(([name, values]) => [name, Object.fromEntries(Object.entries(values).map(([key, value]) =>
    [key, name === 'highText' && key === 'color' ? (theme.dark ? '#8BBCFF' : classicBlue.colors.primary)
      : typeof value === 'string' && key.toLowerCase().includes('color') ? themeColor(theme, value, key) : value]))])) as T;
}

export function contrastRatio(a: string, b: string) {
  function luminance(hex: string) {
    const components = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
    return components[0]! * 0.2126 + components[1]! * 0.7152 + components[2]! * 0.0722;
  }
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
