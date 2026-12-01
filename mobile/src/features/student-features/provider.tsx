import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { authenticatedRequest } from '../auth/provider';
import { authBaseUrl } from '../auth/config';
import { ThemeProvider } from '../../theme/presentation';
import { CompletionAudioEngine } from '../shop/audio-player-provider';
import { createStudentFeaturesApi } from './api';
import { createRemoteStore } from './remote-store';
import { visibleStudentMeetings } from '../student-groups/visibility';
export const studentFeaturesApi = createStudentFeaturesApi(authBaseUrl, authenticatedRequest);
const api = studentFeaturesApi;
function useRemote<T, A extends { list(): Promise<T> }>(adapter: A) {
  const [store] = useState(() => createRemoteStore<T, A>(adapter)), [state, setState] = useState(store.getState());
  useEffect(() => { store.activate(); const stop = store.subscribe(setState); void store.refresh(); return () => { stop(); store.dispose(); }; }, [store]);
  return { ...state, refresh: store.refresh, change: store.change };
}
function useFeatures() {
  const schedule = useRemote<Awaited<ReturnType<typeof api.schedule.list>>, typeof api.schedule>(api.schedule);
  const shop = useRemote<Awaited<ReturnType<typeof api.shop.list>>, typeof api.shop>(api.shop);
  const data = useMemo(() => schedule.data && {
    ...schedule.data, classes: visibleStudentMeetings(schedule.data.classes),
  }, [schedule.data]);
  return { schedule: { ...schedule, data }, shop };
}
const Context = createContext<ReturnType<typeof useFeatures> | null>(null);
export function StudentFeaturesProvider({ children }: PropsWithChildren) {
  const features = useFeatures();
  return <Context.Provider value={features}><ThemeProvider code={features.shop.data?.equippedTheme ?? null}>
    <CompletionAudioEngine settings={features.shop.data}>{children}</CompletionAudioEngine>
  </ThemeProvider></Context.Provider>;
}
export function useStudentFeatures() { const value = useContext(Context); if (!value) throw Error('Student features are missing.'); return value; }
