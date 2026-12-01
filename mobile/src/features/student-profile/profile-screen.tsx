import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { AuthError } from '../auth/contracts';
import { authBaseUrl } from '../auth/config';
import { useAuth } from '../auth/provider';
import { useStudentFeatures } from '../student-features/provider';
import { createProfileApi } from './api';
import { createStudentFeaturesApi } from '../student-features/api';
import { EditProfileScreen } from './edit-screen';
import { editorFor } from './edit-state';
import type { ProfileWorkspace } from './api';
import { canSubmit, confirmedOutcome, profileOperations, refusedBeforeWrite } from './v1-operations';
import type { ProfileOperation } from './v1-operations';
import { ProfileV1View } from './v1-view';
import type { ProfileMessage } from './v1-view';

export function StudentProfileScreen() {
  const { state, session } = useAuth();
  return state.stage === 'ready' && state.user
    ? <AccountProfile key={state.user.id} owner={state.user.id} session={session} authBusy={state.busy} /> : null;
}

function AccountProfile({ owner, session, authBusy }: {
  owner: number; session: ReturnType<typeof useAuth>['session']; authBusy: boolean;
}) {
  const router = useRouter(), { shop } = useStudentFeatures();
  const editor = editorFor(owner);
  const [editing, setEditing] = useState(() => !!editor?.get().pending || !!Object.keys(editor?.get().draft ?? {}).length);
  const [data, setData] = useState<ProfileWorkspace | null>(null);
  const [checking, setChecking] = useState(false), [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<ProfileMessage | null>(null);
  const mounted = useRef(true), working = useRef(false);
  const pending = useSyncExternalStore(profileOperations.subscribe, () => profileOperations.get(owner), () => null);
  const canAccess = useCallback(() => {
    const current = session.getState();
    return current.stage === 'ready' && current.user?.id === owner && !current.busy;
  }, [session, owner]);
  const api = useMemo(() => createProfileApi(authBaseUrl, send => session.request(token => {
    if (!canAccess()) throw new AuthError('session_busy', 'Please wait for your account to reconnect.');
    return send(token);
  }), fetch, true), [session, canAccess]);
  const editorAllowed = useCallback(() => !!editor && editorFor(owner) === editor && canAccess(), [owner, editor, canAccess]);
  const equipApi = useMemo(() => createStudentFeaturesApi(authBaseUrl, send => session.request(token => {
    if (!editorAllowed()) throw new AuthError('session_busy', 'Please reconnect to your account.');
    return send(token);
  }), fetch, true).shop, [session, editorAllowed]);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const refresh = useCallback(async (verifyStatus = false) => {
    const expected = profileOperations.get(owner);
    if (working.current || !canAccess() || expected?.stage === 'pending' || (verifyStatus && expected?.stage !== 'unconfirmed')) return;
    working.current = true;
    setChecking(true);
    try {
      const current = await api.list();
      if (mounted.current && canAccess() && profileOperations.get(owner) === expected) {
        setData(current);
        setError(null);
        if (verifyStatus) setMessage({ kind: 'info', text: 'Profile refreshed. LearnDO couldn’t confirm the earlier request. Repeat actions are unavailable.' });
      }
    } catch (e) {
      if (mounted.current && canAccess()) {
        const text = e instanceof AuthError ? e.message : 'Profile couldn’t load. Please try again.';
        setError(text);
        setMessage({ kind: 'error', text: verifyStatus ? 'Couldn’t check Profile. The earlier request is still unconfirmed.' : text });
      }
    } finally {
      working.current = false;
      if (mounted.current) setChecking(false);
    }
  }, [api, canAccess, owner]);

  // Refresh on entry and after foreground account validation using the existing account lifecycle.
  useFocusEffect(useCallback(() => {
    if (!authBusy) void refresh();
  }, [authBusy, refresh]));

  async function submit(operation: ProfileOperation) {
    if (!canAccess() || !data || error || working.current || !canSubmit(data, operation)) return;
    const entry = profileOperations.begin(owner, operation);
    if (!entry) return;
    setMessage(null);
    try {
      const selected = entry.operation;
      const current = selected.kind === 'restore' ? await api.restore(selected.date)
        : selected.kind === 'claim' ? await api.claim(selected.id)
        : await api.equip(data.badges.find(badge => badge.id === selected.id)?.isDefault ? null : selected.id);
      const notice = confirmedOutcome(selected, current);
      if (!notice || !canAccess()) throw new AuthError('invalid_response', 'The Profile change could not be confirmed.');
      if (!profileOperations.settle(owner, entry, false)) return;
      if (mounted.current) {
        setData(current);
        setError(null);
        setMessage({ kind: 'success', text: notice, badgeId: selected.kind !== 'restore' ? selected.id : undefined });
      }
      void shop.refresh();
    } catch (e) {
      const refused = refusedBeforeWrite(e);
      if (!profileOperations.settle(owner, entry, !refused) || !mounted.current || !canAccess()) return;
      if (refused) {
        const text = e instanceof AuthError ? e.message : 'This change could not be made.';
        setError(text);
        setMessage({ kind: 'error', text, badgeId: operation.kind !== 'restore' ? operation.id : undefined });
      } else {
        setMessage({ kind: 'info', text: 'Change unconfirmed. Check Profile before taking another action.' });
      }
    }
  }

  return <><ProfileV1View data={data} loading={!data && !error} checking={checking}
    busy={checking || authBusy || pending?.stage === 'pending'} disabled={authBusy || !data || !!error || !!pending}
    pending={pending?.stage === 'pending' ? pending.operation : null} unconfirmed={pending?.stage === 'unconfirmed'}
    message={message} error={error} refresh={() => void refresh()} checkStatus={() => void refresh(true)} submit={operation => void submit(operation)}
    back={() => router.back()} settings={() => router.push('/student-settings')}
    customize={() => setEditing(true)} />
    {editing && editor && data && <EditProfileScreen profile={data} editor={editor} api={equipApi} allowed={editorAllowed}
      back={() => { setEditing(false); void refresh(); void shop.refresh(); }}
      shop={() => { setEditing(false); void shop.refresh(); router.navigate({ pathname: '/(student)/shop', params: { category: 'profile' } }); }} />}
  </>;
}

