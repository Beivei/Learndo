import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { useAuth } from '../auth/provider';
import { AuthError } from '../auth/contracts';
import { authBaseUrl } from '../auth/config';
import { createStudentTasksApi } from './api';
import type { Workspace } from './api';
import { visibleStudentTasks } from '../student-groups/visibility';
type Api = ReturnType<typeof createStudentTasksApi>;
function useWorkspace() {
  const { state, session } = useAuth();
  const owner = state.user?.id;
  const api = useMemo(() => createStudentTasksApi(authBaseUrl, send => session.request(token => {
    const current = session.getState();
    if (current.stage !== 'ready' || current.busy || current.user?.id !== owner)
      throw new AuthError('session_busy', 'Please wait for your account to reconnect.');
    return send(token);
  })), [owner, session]);
  const [data, setData] = useState<Workspace | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeError, setNoticeError] = useState(false);
  const working = useRef(false), mounted = useRef(true);
  const refresh = useCallback(async (onLoaded?: () => void) => {
    if (working.current) return;
    working.current = true; setBusy(true);
    try { const result = await api.list(); if (mounted.current) { setData(result); setError(null); onLoaded?.(); } }
    catch (e) { if (mounted.current) { setData(null); setError(e instanceof Error ? e.message : 'Tasks could not load.'); } }
    finally { working.current = false; if (mounted.current) setBusy(false); }
  }, [api]);
  useEffect(() => { mounted.current = true; void refresh(); return () => { mounted.current = false; }; }, [refresh]);
  async function change(action: (api: Api) => Promise<Workspace>) {
    if (working.current || !data || error) return false;
    working.current = true; setBusy(true); setNotice(null); setNoticeError(false);
    try { const result = await action(api); if (mounted.current) { setData(result); setError(null); setNotice(result.notice); } return true; }
    catch (e) { if (mounted.current) { setNoticeError(true); setNotice(e instanceof Error ? e.message : 'Your change could not be confirmed. Refresh before trying again.'); } throw e; }
    finally { working.current = false; if (mounted.current) setBusy(false); }
  }
  const visible = useMemo(() => data && { ...data, tasks: visibleStudentTasks(data.tasks) }, [data]);
  return { data: visible, busy, error, notice, noticeError, dismissNotice: () => setNotice(null), refresh, change };
}
const Context = createContext<ReturnType<typeof useWorkspace> | null>(null);
export function StudentWorkspaceProvider({ children }: PropsWithChildren) { const value = useWorkspace(); return <Context.Provider value={value}>{children}</Context.Provider>; }
export function useStudentWorkspace() { const value = useContext(Context); if (!value) throw Error('Student workspace is missing.'); return value; }
