import { AuthError, isSessionToken, safeAuthMessage } from './contracts';
import type { AccountProfile, AuthApi } from './contracts';
export interface SessionStorage { get(): Promise<string | null>; set(token: string): Promise<void>; remove(): Promise<void> }
export interface SessionState { stage: 'loading' | 'signedOut' | 'ready' | 'unavailable'; user: AccountProfile | null; busy: boolean; error: string | null }
// The credential stays private to this controller and SecureStore, never React state or AsyncStorage.
export function createSession(api: AuthApi, storage: SessionStorage) {
  let state: SessionState = { stage: 'loading', user: null, busy: false, error: null }, working = false;
  const listeners = new Set<(value: SessionState) => void>();
  const publish = (next: SessionState) => { state = next; listeners.forEach(fn => fn(next)); };
  async function run(action: () => Promise<void>) {
    if (working) return false;
    working = true; publish({ ...state, busy: true, error: null });
    try { await action(); return true; }
    catch (e) { publish({ ...state, busy: false, error: safeAuthMessage(e) }); return false; }
    finally { working = false; if (state.busy) publish({ ...state, busy: false }); }
  }
  async function clear(message: string | null = null) {
    // Fail closed if native removal fails. A later retry can finish cleaning the credential.
    publish({ stage: 'unavailable', user: null, busy: true, error: null });
    try { await storage.remove(); } catch { throw new AuthError('storage', 'Secure sign-out could not finish. Please retry.'); }
    publish({ stage: 'signedOut', user: null, busy: false, error: message });
  }
  return {
    // Only trusted API adapters receive the credential; it never enters React state.
    request: async <T,>(send: (token: string) => Promise<T>): Promise<T> => {
      if (state.stage !== 'ready' || !state.user || state.busy) throw new AuthError('session_busy', 'Please wait for your account to reconnect.');
      const owner = state.user.id;
      let token: string | null;
      try { token = await storage.get(); }
      catch { publish({ stage: 'unavailable', user: null, busy: false, error: 'Secure session storage is unavailable. Please retry.' }); throw new AuthError('storage', 'Secure session storage is unavailable. Please retry.'); }
      if (!token || !isSessionToken(token)) { await clear('Please sign in again.'); throw new AuthError('invalid_session', 'Please sign in again.', 401); }
      try {
        const result = await send(token);
        if (state.stage !== 'ready' || state.user?.id !== owner || await storage.get() !== token)
          throw new AuthError('stale_account', 'Your account changed. Please refresh.');
        return result;
      } catch (error) {
        // An old request must never clear a newer account's credential or publish its data.
        if (state.stage === 'ready' && state.user?.id === owner && await storage.get() === token) {
          if (error instanceof AuthError && error.status === 401) await clear('Your session ended. Please sign in again.');
          else if (error instanceof AuthError && (error.code === 'network' || error.status === 503))
            publish({ stage: 'unavailable', user: null, busy: false, error: 'Cannot reach LearnDO securely. Reconnect and retry.' });
        }
        throw error;
      }
    },
    getState: () => state,
    subscribe(fn: (value: SessionState) => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    restore: (preserveReadyScreen = false) => run(async () => {
      // Returning from the camera/document picker must not unmount its pending
      // result. Keep the same owner's screen mounted, but request() still refuses
      // every privileged action while busy. Cold starts remain fully hidden.
      const previous = preserveReadyScreen && state.stage === 'ready' ? state.user : null;
      if (!previous) publish({ stage: 'loading', user: null, busy: true, error: null });
      let token: string | null;
      try { token = await storage.get(); } catch { publish({ stage: 'unavailable', user: null, busy: false, error: null }); throw new AuthError('storage', 'Secure session storage is unavailable. Please retry.'); }
      if (!token) { publish({ stage: 'signedOut', user: null, busy: false, error: null }); return; }
      if (!isSessionToken(token)) { await clear('Please sign in again.'); return; }
      try {
        const user = await api.me(token);
        if (previous && (user.id !== previous.id || await storage.get() !== token))
          throw new AuthError('stale_account', 'Your account changed. Please reconnect.');
        publish({ stage: 'ready', user, busy: false, error: null });
      }
      catch (e) {
        publish({ stage: 'unavailable', user: null, busy: false, error: null });
        // A late refusal from an older credential must not remove a newer one.
        if (previous && await storage.get() !== token)
          throw new AuthError('stale_account', 'Your account changed. Please reconnect.');
        if (e instanceof AuthError && e.status === 401) { await clear('Your session ended. Please sign in again.'); return; }
        throw e;
      }
    }),
    login: (email: string, password: string) => run(async () => {
      const login = await api.login(email, password);
      try {
        const user = await api.me(login.token);
        if (user.id !== login.user.id) throw new AuthError('identity', 'Account confirmation failed. Please sign in again.');
        await storage.set(login.token);
        publish({ stage: 'ready', user, busy: false, error: null });
      } catch {
        try { await api.logout(login.token); } catch { /* No secret or unsafe exception is logged. */ }
        publish({ stage: 'signedOut', user: null, busy: false, error: null });
        throw new AuthError('storage', 'Sign-in could not be securely saved and confirmed. Please try again.');
      }
    }),
    logout: () => run(async () => {
      let token: string | null;
      try { token = await storage.get(); } catch { throw new AuthError('storage', 'Secure session storage is unavailable. Please retry.'); }
      if (token) {
        try { await api.logout(token); }
        catch (e) { if (!(e instanceof AuthError && e.status === 401)) throw new AuthError('logout', 'Logout could not be confirmed by the server. Your session has been kept; please retry.'); }
      }
      await clear();
    }),
  };
}
