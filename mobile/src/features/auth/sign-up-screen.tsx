import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { authApi, challenge, useAuth } from './provider';
import { AuthError, safeAuthMessage } from './contracts';
import { emailFieldError, passwordFieldError, fullNameError } from './validation';
import { SignUpView } from './sign-up-view';
import type { SignUpErrors } from './sign-up-view';

export function SignUpScreen() {
  const { setRegistration } = useAuth();
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const [errors, setErrors] = useState<SignUpErrors>({ name: null, email: null, password: null });
  const [message, setMessage] = useState<string | null>(null), [uncertain, setUncertain] = useState(false), [busy, setBusy] = useState(false);
  const working = useRef(false), validated = useRef(false);
  async function submit() {
    if (working.current) return;
    const next = { name: fullNameError(name), email: emailFieldError(email), password: passwordFieldError(password) };
    validated.current = true;
    setErrors(next); setMessage(null); setUncertain(false);
    if (next.name || next.email || next.password) return;
    working.current = true; setBusy(true);
    const pending = password; setPassword(''); // Preserve existing clearing before the request, including failures.
    try { setRegistration(challenge(email, await authApi.register(name, email, pending))); router.replace('/(auth)/verify-email'); }
    catch (e) {
      // A missing/malformed response is not proof that registration failed.
      const confirmedFailure = e instanceof AuthError && e.status >= 400
        && ['invalid_email', 'invalid_name', 'password_rejected', 'email_unavailable', 'too_many_requests'].includes(e.code);
      setUncertain(!confirmedFailure); setMessage(e instanceof AuthError && e.code === 'invalid_name' ? 'Enter your username (up to 150 characters).' : safeAuthMessage(e));
    } finally { working.current = false; setBusy(false); }
  }
  function edit(field: keyof SignUpErrors, value: string) {
    if (working.current) return;
    if (field === 'name') setName(value); else if (field === 'email') setEmail(value); else setPassword(value);
    if (validated.current) setErrors(previous => ({ ...previous, [field]: field === 'name' ? fullNameError(value) : field === 'email' ? emailFieldError(value) : passwordFieldError(value) }));
    // An uncertain registration is still uncertain when text is edited.
    if (!uncertain) setMessage(null);
  }
  return <SignUpView name={name} email={email} password={password} errors={errors} message={message} uncertain={uncertain} busy={busy}
    onName={v => edit('name', v)} onEmail={v => edit('email', v)} onPassword={v => edit('password', v)} onSubmit={() => void submit()}
    onBack={() => { if (!working.current) { setPassword(''); router.replace('/(auth)/sign-in'); } }} />;
}
