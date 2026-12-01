import { shopOperations } from '../shop/v2-operations';
import { profileOperations } from '../student-profile/v1-operations';
import { syncEditOwner } from '../student-profile/edit-state';
import { taskOperations } from '../student-tasks/v22-operations';
import { pendingScheduleOperations } from '../schedule/pending-operations';
import { createContext, useContext, useEffect, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { createAuthApi } from './api';
import { authBaseUrl } from './config';
import { createRecoveryFlow } from './recovery-state';
import { createSession } from './session';
import { secureSession } from './secure-session';
import type { CodeReceipt } from './contracts';

export const authApi = createAuthApi(authBaseUrl);
const session = createSession(authApi, secureSession);
export const authenticatedRequest = session.request;
export interface Challenge { email: string; receipt: CodeReceipt; resendAt: number; expiresAt: number }
type ContextValue = ReturnType<typeof useAuthValue>;
const Context = createContext<ContextValue | null>(null);
function useAuthValue() {
  const [state, setState] = useState(session.getState());
  useEffect(() => { pendingScheduleOperations.syncOwner(state.stage,state.user ? String(state.user.id) : undefined); }, [state.stage,state.user?.id]);
  const [registration, setRegistration] = useState<Challenge | null>(null);
  const [recoveryFlow] = useState(() => createRecoveryFlow(authApi));
  const [recovery, setRecoveryView] = useState(recoveryFlow.getState());
  const setRecovery = (value: Challenge | null) => { if (value) return recoveryFlow.begin(value); recoveryFlow.clear(); return true; };
  useEffect(() => { const stop = recoveryFlow.subscribe(setRecoveryView); return () => { stop(); recoveryFlow.clear(); }; }, [recoveryFlow]);
  useEffect(() => { recoveryFlow.changeOwner(state.user?.id); if (state.stage === 'ready') recoveryFlow.clear(); }, [state.user?.id, state.stage, recoveryFlow]);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    const sync = (next: typeof state) => { shopOperations.sync(next.stage, next.user?.id); taskOperations.sync(next.stage, next.user?.id); profileOperations.sync(next.stage, next.user?.id); syncEditOwner(next.stage, next.user?.id); setState(next); };
    sync(session.getState());
    const unsubscribe = session.subscribe(sync);
    void session.restore();
    const listener = AppState.addEventListener('change', value => {
      // Returning from the mail app must preserve the signed-out verification form.
      if (value === 'active' && session.getState().stage !== 'signedOut') void session.restore(true);
    });
    return () => { unsubscribe(); listener.remove(); };
  }, []);
  useEffect(() => { if (state.stage === 'ready') { setRegistration(null); setRecovery(null); } }, [state.stage]);
  return { state, session, registration, setRegistration, recovery, setRecovery, recoveryFlow, notice, setNotice };
}
export function AuthProvider({ children }: PropsWithChildren) {
  const value = useAuthValue();
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useAuth() { const value = useContext(Context); if (!value) throw Error('Authentication provider is missing.'); return value; }
export function challenge(email: string, receipt: CodeReceipt): Challenge {
  const now = Date.now(); return { email, receipt, resendAt: now + 60_000, expiresAt: now + receipt.expiresInSeconds * 1000 };
}
