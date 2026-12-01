import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import type { DemoPreferences } from './preferences-repository';
import { demoPreferencesRepository as repository } from './demo-storage';

interface Value {
  state: DemoPreferences | null; busy: boolean; error: string | null;
  refresh(): Promise<void>;
  act(operation: () => Promise<DemoPreferences>): Promise<boolean>;
}
const Context = createContext<Value | null>(null);
export function PreferencesProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<DemoPreferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true), working = useRef(false), sequence = useRef(0);
  const refresh = useCallback(async () => {
    const ticket = ++sequence.current;
    try { const saved = await repository.get(); if (alive.current && ticket === sequence.current) { setState(saved); setError(null); } }
    catch (e) { if (alive.current && ticket === sequence.current) { setState(null); setError(e instanceof Error ? e.message : 'Local preferences could not be loaded.'); } }
  }, []);
  const act = useCallback(async (operation: () => Promise<DemoPreferences>) => {
    if (working.current) return false;
    working.current = true; ++sequence.current; setBusy(true); setError(null);
    try { const saved = await operation(); ++sequence.current; if (alive.current) setState(saved); return true; }
    catch (e) { await refresh(); if (alive.current) setError(e instanceof Error ? e.message : 'The local change could not be saved.'); return false; }
    finally { working.current = false; if (alive.current) setBusy(false); }
  }, [refresh]);
  useEffect(() => {
    alive.current = true; void refresh();
    const listener = AppState.addEventListener('change', value => { if (value === 'active') void refresh(); else ++sequence.current; });
    return () => { alive.current = false; ++sequence.current; listener.remove(); };
  }, [refresh]);
  return <Context.Provider value={{ state, busy, error, refresh, act }}>{children}</Context.Provider>;
}
export function usePreferences() { const value = useContext(Context); if (!value) throw Error('PreferencesProvider is missing.'); return value; }
