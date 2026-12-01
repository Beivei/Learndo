import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { authApi, challenge, useAuth } from './provider';
import { safeAuthMessage } from './contracts';
import { emailFieldError } from './validation';
import { useRecoveryBack } from './recovery-ui';
import { ForgotPasswordView } from './forgot-password-view';

export function ForgotPasswordScreen() {
  const { setRecovery, recovery, recoveryFlow } = useAuth();
  const [email, setEmail] = useState(recovery.email), [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const working = useRef(false), validated = useRef(false);
  const back = () => { if (!working.current && recoveryFlow.cancel()) router.replace('/(auth)/sign-in'); };
  useRecoveryBack(back);
  async function submit() {
    if (working.current) return;
    validated.current = true;
    const invalid = emailFieldError(email); setFieldError(invalid); setError(null); if (invalid) return;
    const wait = recoveryFlow.requestWait(email); if (wait > 0) { setError('Please wait ' + wait + ' seconds before requesting another code.'); return; }
    working.current = true; setBusy(true);
    const epoch = recoveryFlow.stamp();
    try { const receipt = await authApi.forgot(email); if (recoveryFlow.isCurrent(epoch) && setRecovery(challenge(email, receipt))) router.replace('/(auth)/verify-reset-code'); }
    catch (e) { if (recoveryFlow.isCurrent(epoch)) setError(safeAuthMessage(e)); }
    finally { working.current = false; setBusy(false); }
  }
  return <ForgotPasswordView email={email} fieldError={fieldError} error={error} busy={busy} onEmail={v => { if (working.current) return; setEmail(v); if (validated.current) setFieldError(emailFieldError(v)); setError(null); }} onSubmit={() => void submit()}
    onBack={back} />;
}
