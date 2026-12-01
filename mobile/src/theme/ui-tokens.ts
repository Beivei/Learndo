import type { ThemeCode } from '../features/shop/catalog';
import { palettes } from './palettes';

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const uiMetrics = { touch: 48, radius: 12, cardRadius: 16 } as const;
export const typography = {
  title: { fontSize: 28, lineHeight: 36, fontWeight: '700' },
  heading: { fontSize: 20, lineHeight: 28, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 20, fontWeight: '400' },
} as const;

// Opt-in presentation tokens. Existing feature palettes and Shop equipment stay unchanged.
export function uiColors(code: ThemeCode) {
  const theme = palettes[code];
  const backgrounds = {
    theme_classic_blue: ['#F5F7FC', '#EDF2FC'],
    theme_lavender_dreams: ['#F8F6FC', '#F0EAF8'],
    theme_mint_breeze: ['#F4F9F6', '#E6F2EB'],
    theme_cosmic_galaxy: ['#101126', '#25213F'],
  } as const;
  return {
    dark: theme.dark, background: backgrounds[code][0], subtle: backgrounds[code][1],
    surface: theme.surface, text: theme.text, muted: theme.muted,
    primary: theme.primary, onPrimary: theme.onPrimary,
    action: theme.dark ? theme.accent : theme.primary,
    border: theme.dark ? '#514A6B' : '#D8DFEA',
    outline: theme.dark ? '#9288B0' : '#718097',
    star: theme.dark ? '#8BBCFF' : '#2142B1',
    error: theme.dark ? '#FFADBA' : '#A3172B',
    urgency: theme.dark ? {
      red: { text: '#FFADBA', background: '#3B2030', dot: '#F36E85' },
      yellow: { text: '#FFE070', background: '#352E18', dot: '#FFD43B' },
      green: { text: '#8CE4B4', background: '#19342B', dot: '#75DEAA' },
      neutral: { text: theme.muted, background: '#25213F', dot: theme.muted },
    } : {
      red: { text: '#A3172B', background: '#FFF0F2', dot: '#C51E30' },
      yellow: { text: '#755600', background: '#FFF8DC', dot: '#FFD43B' },
      green: { text: '#17623C', background: '#ECF8EF', dot: '#008A3B' },
      neutral: { text: theme.muted, background: backgrounds[code][1], dot: theme.muted },
    },
  };
}
