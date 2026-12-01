import { useEffect, useMemo, useState, useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { authenticatedRequest, useAuth } from '../auth/provider';
import { authBaseUrl } from '../auth/config';
import { createProfileApi } from '../student-profile/api';
import type { ProfileWorkspace } from '../student-profile/api';
import { createRemoteStore } from '../student-features/remote-store';
import type { RemoteState } from '../student-features/remote-store';

const profile = createProfileApi(authBaseUrl, authenticatedRequest);
// Reuse only the existing authorized GET. Restore/claim/equip are never exposed here.
const reader = { list: profile.list };
export function useHomeProfile(localDay: string) {
  const account = useAuth().state, owner = account.user?.id;
  const store = useMemo(() => createRemoteStore<ProfileWorkspace, typeof reader>(reader), [owner]);
  const [snapshot, setSnapshot] = useState<{ owner: number | undefined; value: RemoteState<ProfileWorkspace> }>(() => ({ owner, value: store.getState() }));
  useEffect(() => {
    store.activate(); setSnapshot({ owner, value: store.getState() });
    const stop = store.subscribe(value => setSnapshot({ owner, value }));
    return () => { stop(); store.dispose(); };
  }, [store, owner]);
  useFocusEffect(useCallback(() => {
    if (account.stage === 'ready' && !account.busy && owner !== undefined) void store.refresh();
  }, [store, owner, account.stage, account.busy, localDay]));
  // Never show a previous owner's response while the new effect is being installed.
  const state = snapshot.owner === owner ? snapshot.value : store.getState();
  return { ...state, refresh: store.refresh };
}
