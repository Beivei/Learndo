import { useEffect, useState } from 'react';
import { createRemoteStore } from '../student-features/remote-store';
export function useRemote<T, A extends { list(): Promise<T> }>(api: A) {
  const [store] = useState(() => createRemoteStore<T, A>(api)), [state, setState] = useState(store.getState());
  useEffect(() => { store.activate(); const unsubscribe = store.subscribe(setState); void store.refresh(); return () => { unsubscribe(); store.dispose(); }; }, [store]);
  return { ...state, refresh: store.refresh, change: store.change };
}
