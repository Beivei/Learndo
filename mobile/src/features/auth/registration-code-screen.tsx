import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Button } from '../../components/ui';
import { AuthScreen } from './auth-ui';
import { authApi, challenge, useAuth } from './provider';
import { AuthError, safeAuthMessage } from './contracts';
import { codeError, remainingSeconds } from './validation';
import { RegistrationCodeView } from './registration-code-view';

export function RegistrationCodeScreen() {
  const auth = useAuth(), current = auth.registration;
  const [code, setCode] = useState(''), [error, setError] = useState<string | null>(null);
  const [errorAt, setErrorAt] = useState<'code' | 'general' | 'resend'>('code'), [confirmedResend, setConfirmedResend] = useState(false);
  const [operation, setOperation] = useState<'verify' | 'resend' | null>(null), [now, setNow] = useState(Date.now());
  const working = useRef(false);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  async function submit() {
    if (!current || working.current || remainingSeconds(current.expiresAt) === 0) return;
    const invalid = codeError(code); setError(invalid); setErrorAt('code'); setConfirmedResend(false); if (invalid) return;
    working.current = true; setOperation('verify');
    const pendingCode = code; setCode(''); // Keep the existing secret-clearing semantics.
    try {
      await authApi.verify({ email: current.email, requestToken: current.receipt.requestToken, generation: current.receipt.generation, code: pendingCode });
      auth.setRegistration(null); auth.setNotice('Email verified. You can now sign in.'); router.replace('/(auth)/sign-in');
    } catch (e) { setError(safeAuthMessage(e)); setErrorAt(e instanceof AuthError && e.code === 'invalid_code' ? 'code' : 'general'); }
    finally { working.current = false; setOperation(null); }
  }
  async function resend() {
    if (!current || working.current || remainingSeconds(current.resendAt) > 0) return;
    working.current = true; setOperation('resend'); setError(null); setConfirmedResend(false); setCode('');
    try {
      const receipt = await authApi.resend({ email: current.email, requestToken: current.receipt.requestToken, generation: current.receipt.generation }, false);
      auth.setRegistration(challenge(current.email, receipt)); setNow(Date.now()); setConfirmedResend(true);
    } catch (e) {
      if (e instanceof AuthError && e.retryAfter) auth.setRegistration({ ...current, resendAt: Date.now() + e.retryAfter * 1000 });
      setError(safeAuthMessage(e)); setErrorAt('resend');
    } finally { working.current = false; setOperation(null); }
  }
  if (!current) return <AuthScreen title="Start a new request" subtitle="For your security, email-code requests stay only in this app session.">
    <Button label="Create an account" onPress={() => router.replace('/(auth)/sign-up')} />
    <Button label="Back to sign in" variant="quiet" onPress={() => router.replace('/(auth)/sign-in')} /></AuthScreen>;
  return <RegistrationCodeView email={current.email} code={code} wait={remainingSeconds(current.resendAt, now)} expired={remainingSeconds(current.expiresAt, now) === 0}
    error={error} errorAt={errorAt} operation={operation} confirmedResend={confirmedResend}
    onCode={value => { if (!working.current) { const digits = value.replace(/[^0-9]/g, '').slice(0, 6); setCode(digits); if (error) { setError(codeError(digits)); setErrorAt('code'); } if (digits.length) setConfirmedResend(false); } }}
    onSubmit={() => void submit()} onResend={() => void resend()}
    onCancel={() => { if (!working.current) { auth.setRegistration(null); setCode(''); router.replace('/(auth)/sign-in'); } }} />;
}
