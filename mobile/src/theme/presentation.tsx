import { createContext, useCallback, useContext, useMemo } from 'react';
import type { PropsWithChildren } from 'react';
import type { ThemeCode } from '../features/shop/catalog';
import { colorStyles, palettes, themeColor } from './palettes';

const ThemeContext = createContext(palettes.theme_classic_blue);
export function ThemeProvider({ code, children }: PropsWithChildren<{ code: ThemeCode | null }>) {
  return <ThemeContext.Provider value={palettes[code ?? 'theme_classic_blue']}>{children}</ThemeContext.Provider>;
}
export function useAppTheme() { return useContext(ThemeContext); }
export function usePresentation<T extends Record<string, object>>(baseStyles: T) {
  const theme = useAppTheme();
  const styles = useMemo(() => colorStyles(baseStyles, theme), [baseStyles, theme]);
  const ink = useCallback((value: string) => themeColor(theme, value), [theme]);
  return { styles, ink, theme };
}
