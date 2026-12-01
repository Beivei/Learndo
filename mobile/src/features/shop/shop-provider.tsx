import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { ThemeProvider } from '../../theme/presentation';
import type { ShopState } from './repository';
import { demoShopRepository as repository } from './demo-storage';

interface ShopContextValue {
  state: ShopState | null;
  busy: boolean;
  error: string | null;
  refresh(): Promise<void>;
  act(operation: () => Promise<ShopState>): Promise<boolean>;
}
const ShopContext = createContext<ShopContextValue | null>(null);
export function ShopProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<ShopState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const mounted = useRef(true);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const ticket = ++sequence.current;
    try { const saved = await repository.get(); if (mounted.current && ticket === sequence.current) { setState(saved); setError(null); } }
    catch (e) { if (mounted.current && ticket === sequence.current) { setState(null); setError(e instanceof Error ? e.message : 'The Demo Points wallet could not be read.'); } }
  }, []);
  const act = useCallback(async (operation: () => Promise<ShopState>) => {
    if (working.current) return false;
    working.current = true; ++sequence.current; setBusy(true); setError(null);
    try { const saved = await operation(); ++sequence.current; if (mounted.current) setState(saved); return true; }
    catch (e) { await refresh(); if (mounted.current) setError(e instanceof Error ? e.message : 'Your demo purchase could not be saved.'); return false; }
    finally { working.current = false; if (mounted.current) setBusy(false); }
  }, [refresh]);
  useEffect(() => {
    mounted.current = true; void refresh();
    const listener = AppState.addEventListener('change', status => { if (status === 'active') void refresh(); else ++sequence.current; });
    return () => { mounted.current = false; ++sequence.current; listener.remove(); };
  }, [refresh]);
  return <ShopContext.Provider value={{ state, busy, error, refresh, act }}>
    <ThemeProvider code={state?.equippedTheme ?? null}>{children}</ThemeProvider>
  </ShopContext.Provider>;
}
export function useShop() { const value = useContext(ShopContext); if (!value) throw new Error('ShopProvider is missing.'); return value; }
