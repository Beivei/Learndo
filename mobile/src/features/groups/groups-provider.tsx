import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { millisecondsUntilNextDay } from '../dashboard/model';
import type { GroupsState } from './model';
import { demoGroupsRepository } from './demo-storage';

interface Value { state: GroupsState | null; error: string | null; busy: boolean; now: Date; refresh(): Promise<void>; act(operation: () => Promise<GroupsState>): Promise<boolean> }
const Context = createContext<Value | null>(null);
export function GroupsProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<GroupsState | null>(null), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [now, setNow] = useState(new Date());
  const alive = useRef(true), working = useRef(false), generation = useRef(0);
  const refresh = useCallback(async () => {
    const ticket = ++generation.current;
    try { const next = await demoGroupsRepository.get(); if (alive.current && ticket === generation.current) { setState(next); setError(null); setNow(new Date()); } }
    catch (e) { if (alive.current && ticket === generation.current) { setState(null); setError(e instanceof Error ? e.message : 'Groups could not be loaded.'); } }
  }, []);
  const act = useCallback(async (operation: () => Promise<GroupsState>) => {
    if (working.current) return false;
    working.current = true; ++generation.current; setBusy(true); setError(null);
    try { const next = await operation(); ++generation.current; if (alive.current) { setState(next); setNow(new Date()); } return true; }
    catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'Your Groups change could not be saved.'); throw e; }
    finally { working.current = false; if (alive.current) setBusy(false); }
  }, []);
  useEffect(() => {
    alive.current = true; void refresh(); let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { if (timer !== undefined) clearTimeout(timer); };
    const arm = () => { stop(); timer = setTimeout(() => { void refresh(); arm(); }, millisecondsUntilNextDay(new Date())); };
    arm(); const listener = AppState.addEventListener('change', value => { if (value === 'active') { void refresh(); arm(); } else { stop(); ++generation.current; } });
    return () => { alive.current = false; ++generation.current; stop(); listener.remove(); };
  }, [refresh]);
  return <Context.Provider value={{ state, error, busy, now, refresh, act }}>{children}</Context.Provider>;
}
export function useGroups() { const value = useContext(Context); if (!value) throw Error('GroupsProvider is missing.'); return value; }
export function useRefreshGroups() { const { refresh } = useGroups(); useFocusEffect(useCallback(() => { void refresh(); }, [refresh])); }
