import { AuthError, safeAuthMessage } from './contracts';
import type { AuthApi, CodeReceipt } from './contracts';
export interface RecoveryChallenge { email: string; receipt: CodeReceipt; resendAt: number; expiresAt: number }
export type RecoveryStage = 'idle' | 'request' | 'code' | 'verified' | 'expired' | 'unavailable' | 'success' | 'uncertain';
export interface RecoveryViewState { stage: RecoveryStage; email: string; busy: boolean; error: string | null; errorCode: string | null; wait: number; codeExpired: boolean; resent: boolean }
// Only safe presentation state is observable. Ticket and receipt stay in this
// closure; no storage adapter, route payload, logger or session token is involved.
export function createRecoveryFlow(api: Pick<AuthApi, 'verifyRecovery' | 'resetVerified' | 'resend'>,
  wall = () => Date.now(), monotonic = () => performance.now()) {
  let challenge: RecoveryChallenge | null = null, ticket: string | null = null, ticketUntil = 0, codeUntil = 0, resendUntil = 0;
  let stage: RecoveryStage = 'idle', email = '', busy = false, error: string | null = null, errorCode: string | null = null, resent = false, revision = 0, owner: number | undefined;
  const listeners = new Set<(s: RecoveryViewState) => void>();
  const view = (): RecoveryViewState => ({ stage, email, busy, error, errorCode, wait: Math.max(0, Math.ceil((resendUntil - monotonic()) / 1000)), codeExpired: !!challenge && monotonic() >= codeUntil, resent });
  const publish = () => listeners.forEach(fn => fn(view()));
  function clear() { revision++; challenge = null; ticket = null; ticketUntil = 0; codeUntil = 0; resendUntil = 0; email = ''; stage = 'idle'; busy = false; error = null; errorCode = null; resent = false; publish(); }
  function expire() { ticket = null; stage = 'expired'; error = 'This password reset request has expired and can no longer be used. Restart password recovery to continue.'; errorCode = 'recovery_expired'; }
  function setChallenge(value: RecoveryChallenge) {
    challenge = { ...value, receipt: { ...value.receipt } }; email = value.email;
    codeUntil = monotonic() + Math.max(0, value.expiresAt - wall()); resendUntil = monotonic() + Math.max(0, value.resendAt - wall());
  }
  function fail(e: unknown) { error = safeAuthMessage(e); errorCode = e instanceof AuthError ? e.code : 'unknown'; }
  return {
    getState: view,
    stamp: () => revision,
    isCurrent: (stamp: number) => revision === stamp && owner === undefined,
    subscribe(fn: (s: RecoveryViewState) => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    clear,
    changeOwner(value: number | undefined) { if (owner !== value) { owner = value; clear(); } },
    begin(value: RecoveryChallenge) { if (owner !== undefined) return false; clear(); setChallenge(value); stage = 'code'; publish(); return true; },
    requestWait(value: string) { return challenge && value.toLowerCase() === email.toLowerCase() ? view().wait : 0; },
    cancel() { if (busy) return false; clear(); return true; },
    backToRequest() { if (busy) return false; revision++; ticket = null; stage = 'request'; error = null; errorCode = null; publish(); return true; },
    backToVerify() { if (busy || !challenge) return false; revision++; ticket = null; stage = 'code'; error = null; errorCode = null; publish(); return true; },
    restart() { if (busy) return false; revision++; ticket = null; stage = 'request'; error = null; errorCode = null; resent = false; publish(); return true; },
    tick() { if (stage === 'verified' && !busy && monotonic() >= ticketUntil) expire(); publish(); },
    async verify(code: string) {
      if (busy || stage !== 'code' || !challenge || view().codeExpired || !/^\d{6}$/.test(code)) return false;
      const version = revision, original = challenge, started = monotonic(); busy = true; error = null; errorCode = null; resent = false; publish();
      try {
        const result = await api.verifyRecovery({ email: original.email, requestToken: original.receipt.requestToken, generation: original.receipt.generation, code });
        if (revision !== version) return false;
        ticketUntil = Math.min(codeUntil, started + Date.parse(result.expiresAt) - Date.parse(result.serverNow));
        if (monotonic() >= ticketUntil) { expire(); return false; }
        ticket = result.recoveryToken; stage = 'verified'; return true;
      } catch (e) { if (revision === version) fail(e); return false; }
      finally { if (revision === version) { busy = false; publish(); } }
    },
    async resend() {
      if (busy || stage !== 'code' || !challenge || view().wait > 0) return false;
      const version = revision, original = challenge; busy = true; error = null; errorCode = null; resent = false; ticket = null; publish();
      try {
        const receipt = await api.resend({ email: original.email, requestToken: original.receipt.requestToken, generation: original.receipt.generation }, true);
        if (revision !== version) return false;
        setChallenge({ email: original.email, receipt, resendAt: wall() + 60_000, expiresAt: wall() + receipt.expiresInSeconds * 1000 }); resent = true; return true;
      } catch (e) { if (revision === version) { fail(e); if (e instanceof AuthError && e.retryAfter) resendUntil = monotonic() + e.retryAfter * 1000; } return false; }
      finally { if (revision === version) { busy = false; publish(); } }
    },
    async complete(newPassword: string, confirmNewPassword: string) {
      if (busy || stage !== 'verified' || !challenge || !ticket) return false;
      if (monotonic() >= ticketUntil) { expire(); publish(); return false; }
      const version = revision, original = challenge, pending = ticket; ticket = null; busy = true; error = null; errorCode = null; publish();
      try {
        await api.resetVerified({ email: original.email, requestToken: original.receipt.requestToken, generation: original.receipt.generation, recoveryToken: pending, newPassword, confirmNewPassword });
        if (revision !== version) return false;
        challenge = null; email = ''; stage = 'success'; return true;
      } catch (e) {
        if (revision !== version) return false;
        if (e instanceof AuthError && ['password_rejected', 'password_confirmation', 'too_many_requests'].includes(e.code)) {
          if (monotonic() < ticketUntil) { ticket = pending; fail(e); } else expire();
        } else if (e instanceof AuthError && e.code === 'recovery_expired') expire();
        else if (e instanceof AuthError && e.code === 'invalid_recovery') { stage = 'unavailable'; fail(e); }
        else { stage = 'uncertain'; error = null; errorCode = null; }
        return false;
      } finally { if (revision === version) { busy = false; publish(); } }
    },
  };
}
